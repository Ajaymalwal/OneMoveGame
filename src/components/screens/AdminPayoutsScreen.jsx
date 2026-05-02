import React, { useEffect, useState } from 'react'
import { leaderboardAPI, userAPI } from '../../services/api'
import { trackEvent } from '../../services/analytics'
import TonIcon from '../TonIcon'

const DEFAULT_STATUS = 'pending'
const DEFAULT_STARS_STATUS = 'all'

const AdminPayoutsScreen = ({ onBack }) => {
  const [mode, setMode] = useState('tonPayouts')
  const [status, setStatus] = useState(DEFAULT_STATUS)
  const [starsStatus, setStarsStatus] = useState(DEFAULT_STARS_STATUS)
  const [token, setToken] = useState(() => localStorage.getItem('adminToken') || '')
  const [items, setItems] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const fetchPayouts = async (nextPage = page, nextStatus = status) => {
    setLoading(true)
    setError('')
    try {
      const response = await leaderboardAPI.getPayouts({
        status: nextStatus,
        page: nextPage,
        limit: 50,
        token
      })
      setItems(response.data.items || [])
      setPage(response.data.page || 1)
      setTotalPages(response.data.totalPages || 1)
      trackEvent('admin_payouts_refresh', { status: nextStatus, page: nextPage })
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load payouts')
    } finally {
      setLoading(false)
    }
  }

  const fetchStarsTopups = async (nextPage = page, nextStatus = starsStatus) => {
    setLoading(true)
    setError('')
    try {
      const response = await userAPI.getAdminStarsTopups({
        status: nextStatus,
        page: nextPage,
        limit: 50
      })
      setItems(response.data.items || [])
      setPage(response.data.page || 1)
      setTotalPages(response.data.totalPages || 1)
      trackEvent('admin_stars_topups_refresh', { status: nextStatus, page: nextPage })
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load Stars payments')
    } finally {
      setLoading(false)
    }
  }

  const handleProcess = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await leaderboardAPI.processPayouts({ limit: 25, token })
      trackEvent('admin_payouts_process', response.data)
      await fetchPayouts(1, status)
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to process payouts')
      setLoading(false)
    }
  }

  useEffect(() => {
    if (mode === 'tonPayouts') {
      fetchPayouts(1, status)
    } else {
      fetchStarsTopups(1, starsStatus)
    }
  }, [mode, status, starsStatus])

  const handleTokenChange = (value) => {
    setToken(value)
    localStorage.setItem('adminToken', value)
  }

  return (
    <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
      <header className="flex items-center justify-between px-6 pt-6 pb-2">
        <div>
          <h1 className="text-2xl font-extrabold text-zinc-900 dark:text-white">Admin Audit</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {mode === 'tonPayouts' ? 'TON payout queue' : 'Telegram Stars payment history'}
          </p>
        </div>
        <button
          onClick={onBack}
          className="w-10 h-10 rounded-full bg-white dark:bg-white/10 shadow-sm flex items-center justify-center"
        >
          <span className="material-symbols-outlined text-zinc-700 dark:text-zinc-300">arrow_back</span>
        </button>
      </header>

      <div className="px-6 pt-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setMode('tonPayouts')}
            className={`px-3 py-2 rounded-xl text-sm font-semibold border ${
              mode === 'tonPayouts'
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark text-zinc-700 dark:text-zinc-300'
            }`}
          >
            TON Payouts
          </button>
          <button
            onClick={() => setMode('starsTopups')}
            className={`px-3 py-2 rounded-xl text-sm font-semibold border ${
              mode === 'starsTopups'
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark text-zinc-700 dark:text-zinc-300'
            }`}
          >
            Stars Payments
          </button>
        </div>
        <input
          value={token}
          onChange={(event) => handleTokenChange(event.target.value)}
          placeholder="Optional payout token"
          className="w-full px-4 py-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark text-sm"
        />
        <div className="flex gap-2">
          <select
            value={mode === 'tonPayouts' ? status : starsStatus}
            onChange={(event) => {
              if (mode === 'tonPayouts') {
                setStatus(event.target.value)
              } else {
                setStarsStatus(event.target.value)
              }
            }}
            className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark text-sm"
          >
            {mode === 'tonPayouts' ? (
              <>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
                <option value="manual">Manual</option>
                <option value="all">All</option>
              </>
            ) : (
              <>
                <option value="all">All</option>
                <option value="pending">Pending</option>
                <option value="processing">Processing</option>
                <option value="paid">Paid</option>
                <option value="failed">Failed</option>
                <option value="cancelled">Cancelled</option>
              </>
            )}
          </select>
          <button
            onClick={() => {
              if (mode === 'tonPayouts') {
                fetchPayouts(1, status)
              } else {
                fetchStarsTopups(1, starsStatus)
              }
            }}
            className="px-4 py-2 rounded-xl bg-zinc-900 text-white text-sm"
            disabled={loading}
          >
            Refresh
          </button>
        </div>
        {mode === 'tonPayouts' ? (
          <button
            onClick={handleProcess}
            className="w-full px-4 py-2 rounded-xl bg-primary text-zinc-900 text-sm font-semibold"
            disabled={loading}
          >
            Process Queue
          </button>
        ) : null}
        {error && (
          <p className="text-sm text-red-600">{error}</p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4 space-y-3">
        {items.length === 0 && !loading && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {mode === 'tonPayouts' ? 'No payouts found.' : 'No Stars payments found.'}
          </p>
        )}
        {items.map((item) => {
          if (mode === 'starsTopups') {
            return (
              <div key={item._id} className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{item.telegramId}</span>
                  <span className="text-xs uppercase tracking-wide text-zinc-500">{item.status}</span>
                </div>
                <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {item.purpose || 'topup'}: {item.packageId} • Currency: {item.currency}
                </div>
                <div className="mt-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                  {item.starsAmount} stars (charged {item.totalAmount} {item.currency})
                </div>
                <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Created: {item.createdAt ? new Date(item.createdAt).toLocaleString() : '—'}
                </div>
                <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Paid: {item.paidAt ? new Date(item.paidAt).toLocaleString() : '—'}
                </div>
                {item.error ? (
                  <div className="mt-2 text-xs text-red-600">{item.error}</div>
                ) : null}
              </div>
            )
          }

          return (
            <div key={item._id} className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{item.telegramId}</span>
                <span className="text-xs uppercase tracking-wide text-zinc-500">{item.status}</span>
              </div>
              <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                {item.source} • {item.periodKey}
              </div>
              <div className="mt-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                <span className="inline-flex items-center gap-1">
                  <TonIcon className="w-4 h-4 text-emerald-500" />
                  {item.netAmount ?? item.amount} TON
                </span>
              </div>
              {item.fee ? (
                <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    Fee:
                    <TonIcon className="w-3.5 h-3.5 text-emerald-500" />
                    {item.fee} TON
                  </span>
                </div>
              ) : null}
              <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Attempts: {item.attempts} • Updated: {item.updatedAt ? new Date(item.updatedAt).toLocaleString() : '—'}
              </div>
              {item.lastError && (
                <div className="mt-2 text-xs text-red-600">{item.lastError}</div>
              )}
            </div>
          )
        })}
        <div className="flex items-center justify-between pt-2">
          <button
            onClick={() => {
              if (mode === 'tonPayouts') {
                fetchPayouts(Math.max(1, page - 1), status)
              } else {
                fetchStarsTopups(Math.max(1, page - 1), starsStatus)
              }
            }}
            disabled={page <= 1 || loading}
            className="px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10"
          >
            Prev
          </button>
          <span className="text-xs text-zinc-500">Page {page} of {totalPages}</span>
          <button
            onClick={() => {
              if (mode === 'tonPayouts') {
                fetchPayouts(Math.min(totalPages, page + 1), status)
              } else {
                fetchStarsTopups(Math.min(totalPages, page + 1), starsStatus)
              }
            }}
            disabled={page >= totalPages || loading}
            className="px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  )
}

export default AdminPayoutsScreen
