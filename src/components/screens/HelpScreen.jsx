import React from 'react'

const HelpScreen = ({ onBack }) => {
  const faqs = [
    {
      question: 'How do I play?'
      , answer: 'Select a level and make one move to reach the target. If you solve it, you unlock the next level.'
    },
    {
      question: 'How do leaderboards work?'
      , answer: 'Wins and coins contribute to daily, weekly, and monthly leaderboards. Rankings update after eligible rewards are earned.'
    },
    {
      question: 'How can I earn more coins?'
      , answer: 'Win levels, complete tasks, claim daily ad rewards, and use referral codes to earn bonus coins.'
    },
    {
      question: 'How can I win more?'
      , answer: 'Play regularly, avoid timeouts, and use hints only when needed. Consistent wins boost your leaderboard rank.'
    },
    {
      question: 'How do I receive stars?'
      , answer: 'Stars are earned from leaderboard rewards and special prize payouts. Keep climbing the rankings to receive stars.'
    },
    {
      question: 'What are tickets used for?'
      , answer: 'Tickets let you enter weekly and monthly leaderboards for bigger rewards.'
    },
    {
      question: 'How do I earn tickets?'
      , answer: 'You receive tickets from leaderboard eligibility and periodic rewards. Keep playing to stay eligible.'
    },
    {
      question: 'How can I earn more stars?'
      , answer: 'Focus on weekly and monthly rankings, since top positions award the most stars.'
    },
    {
      question: 'How do I withdraw stars?'
      , answer: 'Stars are automatically converted to Telegram Stars and paid out to your account. Check the leaderboard rewards section for payout status.'
    }
  ]

  return (
    <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
      <div className="sticky top-0 z-20 bg-background-light dark:bg-background-dark border-b border-zinc-200 dark:border-white/10 px-6 py-4">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
          >
            <span className="material-symbols-outlined">arrow_back</span>
          </button>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Help & Support</h1>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4">
        {faqs.map((faq) => (
          <div
            key={faq.question}
            className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark p-4"
          >
            <div className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Question</div>
            <div className="mt-1 text-lg font-bold text-zinc-900 dark:text-white">{faq.question}</div>
            <div className="mt-3 text-sm text-zinc-700 dark:text-zinc-300">{faq.answer}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default HelpScreen
