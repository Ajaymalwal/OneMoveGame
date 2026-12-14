import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Startup />
  </React.StrictMode>
)

function Startup() {
  const [phase, setPhase] = useState('waiting')

  useEffect(() => {
    const script = document.getElementById('telegram-sdk')
    const fail = () => setPhase('failed')
    const loaded = () => {
      clearTimeout(timer)
      const sdk = window.Telegram?.WebApp
      if (!sdk || typeof sdk.ready !== 'function') return fail()
      // Never let a missing launch turn into a cached browser login.
      setPhase(sdk.initData?.trim() || import.meta.env.DEV ? 'ready' : 'outside')
    }
    // Keep listening after timeout. A slow response can still finish safely.
    const timer = setTimeout(fail, 8000)
    script.addEventListener('load', loaded)
    script.addEventListener('error', fail)
    if (window.Telegram?.WebApp) loaded()
    else if (script.dataset.failed) fail()
    return () => {
      clearTimeout(timer)
      script.removeEventListener('load', loaded)
      script.removeEventListener('error', fail)
    }
  }, [])

  if (phase === 'ready') return <App />
  const waiting = phase === 'waiting'
  const outside = phase === 'outside'
  return (
    <main className="min-h-screen bg-[#0d1b14] text-white flex flex-col items-center justify-center gap-4 text-center px-6">
      <h1 className="text-3xl font-bold">One Move</h1>
      <p role={waiting ? 'status' : 'alert'} className="max-w-sm">
        {waiting ? 'Connecting to Telegram…' : outside
          ? 'Open One Move from the Play button in Telegram to sign in.'
          : 'Couldn’t connect to Telegram. Check your connection or switch networks, then try again.'}
      </p>
      {!waiting && !outside && (
        /* A new document prevents two copies of the SDK racing. */
        <button className="rounded-xl bg-green-700 px-6 py-3 font-bold"
          onClick={() => window.location.reload()}>Try again</button>
      )}
    </main>
  )
}
