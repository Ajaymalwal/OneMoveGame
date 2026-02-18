import React, { useEffect, useState } from 'react'
import { leaderboardAPI } from '../../services/api'
import { trackEvent } from '../../services/analytics'

const DEFAULT_STATUS = 'pending'

const AdminPayoutsScreen = ({ onBack }) => {
  const [status, setStatus] = useState(DEFAULT_STATUS)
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
    fetchPayouts(1, status)
  }, [status])

  const handleTokenChange = (value) => {
    setToken(value)
    localStorage.setItem('adminToken', value)
  }

  return (
    <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
      <header className="flex items-center justify-between px-6 pt-6 pb-2">
        <div>
          <h1 className="text-2xl font-extrabold text-zinc-900 dark:text-white">TON Payouts</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Pending and failed payouts</p>
        </div>
        <button
          onClick={onBack}
          className="w-10 h-10 rounded-full bg-white dark:bg-white/10 shadow-sm flex items-center justify-center"
        >
          <span className="material-symbols-outlined text-zinc-700 dark:text-zinc-300">arrow_back</span>
        </button>
      </header>

      <div className="px-6 pt-4 space-y-3">
        <input
          value={token}
          onChange={(event) => handleTokenChange(event.target.value)}
          placeholder="Admin token"
          className="w-full px-4 py-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark text-sm"
        />
        <div className="flex gap-2">
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark text-sm"
          >
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="manual">Manual</option>
            <option value="all">All</option>
          </select>
          <button
            onClick={() => fetchPayouts(1, status)}
            className="px-4 py-2 rounded-xl bg-zinc-900 text-white text-sm"
            disabled={loading}
          >
            Refresh
          </button>
        </div>
        <button
          onClick={handleProcess}
          className="w-full px-4 py-2 rounded-xl bg-primary text-zinc-900 text-sm font-semibold"
          disabled={loading}
        >
          Process Queue
        </button>
        {error && (
          <p className="text-sm text-red-600">{error}</p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4 space-y-3">
        {items.length === 0 && !loading && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">No payouts found.</p>
        )}
        {items.map((item) => (
          <div key={item._id} className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{item.telegramId}</span>
              <span className="text-xs uppercase tracking-wide text-zinc-500">{item.status}</span>
            </div>
            <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {item.source} • {item.periodKey}
            </div>
            <div className="mt-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {item.netAmount ?? item.amount} TON
            </div>
            {item.fee ? (
              <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Fee: {item.fee} TON
              </div>
            ) : null}
            <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Attempts: {item.attempts} • Updated: {item.updatedAt ? new Date(item.updatedAt).toLocaleString() : '—'}
            </div>
            {item.lastError && (
              <div className="mt-2 text-xs text-red-600">{item.lastError}</div>
            )}
          </div>
        ))}
        <div className="flex items-center justify-between pt-2">
          <button
            onClick={() => fetchPayouts(Math.max(1, page - 1), status)}
            disabled={page <= 1 || loading}
            className="px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/10"
          >
            Prev
          </button>
          <span className="text-xs text-zinc-500">Page {page} of {totalPages}</span>
          <button
            onClick={() => fetchPayouts(Math.min(totalPages, page + 1), status)}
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
