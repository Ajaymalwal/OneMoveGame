import React from 'react'

const BottomNav = ({ currentTab, onTabChange }) => {
  const tabs = [
    { id: 'leaderboard', icon: 'trophy', label: 'Leaderboard' },
    { id: 'home', icon: 'home', label: 'Home' },
    { id: 'tasks', icon: 'task_alt', label: 'Tasks' },
    { id: 'profile', icon: 'person', label: 'Profile' },
  ]

  return (
    <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-white dark:bg-surface-dark border-t border-zinc-200 dark:border-white/10 shadow-lg flex items-center justify-around z-40">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onTabChange(tab.id)}
          className={`flex-1 flex flex-col items-center justify-center py-4 px-3 transition-colors duration-200 ${
            currentTab === tab.id
              ? 'text-primary'
              : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-600 dark:hover:text-zinc-400'
          }`}
        >
          <span className={`material-symbols-outlined text-[24px] mb-1 ${
            currentTab === tab.id ? 'font-bold' : ''
          }`}>
            {tab.icon}
          </span>
          <span className="text-xs font-semibold">{tab.label}</span>
        </button>
      ))}
    </nav>
  )
}

export default BottomNav
