import React from 'react'

const RetryModal = ({
  icon,
  iconClassName = '',
  iconContainerClassName = 'mb-5 w-16 h-16 rounded-full bg-red-500/10 dark:bg-red-500/10 flex items-center justify-center',
  title,
  message,
  messageClassName = 'text-sm text-zinc-600 dark:text-zinc-400 mb-6',
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  primaryButtonClassName = 'w-full py-3 bg-primary hover:bg-primary-dark disabled:opacity-60 text-zinc-900 font-bold rounded-2xl transition-colors',
  adLabel,
  onAd,
  adDisabled = false,
  adLabelClassName = 'text-xs font-bold text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 transition-colors uppercase tracking-wide',
  adButtonClassName = 'w-full py-3 bg-transparent border-[2.5px] border-zinc-100 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-2xl active:scale-[0.98] transition-all flex items-center justify-center gap-2 group',
  coinLabel,
  onCoin,
  coinDisabled = false,
  coinHint,
  coinLabelClassName = 'text-xs font-bold text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 transition-colors uppercase tracking-wide',
  coinButtonClassName = 'w-full py-3 bg-transparent border-[2.5px] border-zinc-100 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-2xl active:scale-[0.98] transition-all flex items-center justify-center gap-2 group',
  footerLabel,
  onFooter,
  footerButtonClassName = 'mt-3 w-full py-3 bg-transparent border-2 border-zinc-200 dark:border-white/10 rounded-2xl text-zinc-700 dark:text-zinc-300 font-semibold',
  overlayClassName = 'bg-black/50 dark:bg-black/70 backdrop-blur-sm',
  cardClassName = 'bg-white dark:bg-surface-dark rounded-3xl p-8 max-w-xs w-full shadow-2xl flex flex-col items-center text-center'
}) => {
  const showCoinHint = Boolean(coinHint) && coinDisabled
  const hasPrimary = primaryLabel && onPrimary
  const hasAd = adLabel && onAd
  const hasCoin = coinLabel && onCoin
  const renderLabel = (label, className) => {
    if (label === null || label === undefined) return null
    if (typeof label === 'string' || typeof label === 'number') {
      return <span className={className}>{label}</span>
    }
    return label
  }

  return (
    <div className={`absolute inset-0 z-50 flex items-center justify-center p-6 ${overlayClassName}`}>
      <div className={cardClassName}>
        {icon && (
          <div className={iconContainerClassName}>
            <span className={`material-symbols-outlined text-4xl ${iconClassName}`}>{icon}</span>
          </div>
        )}
        {title && (
          <h2 className="text-2xl font-bold text-zinc-900 dark:text-white mb-2">{title}</h2>
        )}
        {message && (
          <p className={messageClassName}>{message}</p>
        )}
        {hasPrimary && (
          <button
            onClick={onPrimary}
            disabled={primaryDisabled}
            className={primaryButtonClassName}
          >
            {primaryLabel}
          </button>
        )}
        {(hasAd || hasCoin) && (
          <div className={hasPrimary ? 'mt-3 w-full space-y-2' : 'w-full space-y-2'}>
            {hasAd && (
              <button
                onClick={onAd}
                disabled={adDisabled}
                className={adButtonClassName}
              >
                {renderLabel(adLabel, adLabelClassName)}
                <span className="material-symbols-outlined text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 text-[20px] transition-colors">
                  play_circle
                </span>
              </button>
            )}
            {hasCoin && (
              <div className="w-full">
                <button
                  onClick={onCoin}
                  disabled={coinDisabled}
                  className={coinButtonClassName}
                >
                  {renderLabel(coinLabel, coinLabelClassName)}
                  <span className="material-symbols-outlined text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 text-[20px] transition-colors">
                    paid
                  </span>
                </button>
                {showCoinHint && (
                  <p className="mt-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    {coinHint}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        {footerLabel && onFooter && (
          <button
            onClick={onFooter}
            className={footerButtonClassName}
          >
            {footerLabel}
          </button>
        )}
      </div>
    </div>
  )
}

export default RetryModal
