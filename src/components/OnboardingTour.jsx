import React, { useState } from 'react'
import { userAPI } from '../services/api'
import TonIcon from './TonIcon'

const OnboardingTour = ({ onComplete }) => {
  const [showBonusIntro, setShowBonusIntro] = useState(true)
  const [currentStep, setCurrentStep] = useState(0)
  const [isSkipping, setIsSkipping] = useState(false)
  const [isCompleting, setIsCompleting] = useState(false)

  const steps = [
    {
      icon: 'games',
      title: 'Welcome to One Move Game!',
      description: 'Solve chess puzzles in a single move. The faster you solve, the better!',
      highlight: null
    },
    {
      icon: 'touch_app',
      title: 'How to Play',
      description: 'Click or tap on the chess board to make your move. You have one move to solve the puzzle.',
      highlight: 'board'
    },
    {
      icon: 'access_time',
      title: 'Time Challenge',
      description: 'You have 60 seconds to solve each puzzle. The faster you solve, the more coins you earn!',
      highlight: 'timer'
    },
    {
      icon: 'trending_up',
      title: 'Level Up',
      description: 'Complete puzzles to level up and unlock weekly and monthly leaderboards for better rewards.',
      highlight: null
    },
    {
      icon: 'emoji_events',
      title: 'Earn Rewards',
      description: 'Win coins, tickets, and TON tokens. Climb the leaderboards and access exclusive rewards.',
      highlight: null
    }
  ]

  const handleSkip = async () => {
    setIsSkipping(true)
    try {
      await userAPI.completeOnboarding()
      onComplete?.()
    } catch (error) {
      console.error('Failed to skip onboarding:', error)
      setIsSkipping(false)
    }
  }

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1)
    } else {
      handleComplete()
    }
  }

  const handleComplete = async () => {
    setIsCompleting(true)
    try {
      await userAPI.completeOnboarding()
      onComplete?.()
    } catch (error) {
      console.error('Failed to complete onboarding:', error)
      setIsCompleting(false)
    }
  }

  const step = steps[currentStep]

  if (showBonusIntro) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
        <div className="bg-white dark:bg-surface-dark rounded-3xl p-8 max-w-sm mx-4 shadow-2xl animate-in fade-in zoom-in duration-300">
          <h2 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-3 text-center">
            Welcome Bonus
          </h2>

          <div className="flex justify-center mb-5">
            <div className="w-20 h-20 rounded-full bg-primary/10 dark:bg-primary/5 flex items-center justify-center">
              <TonIcon className="w-10 h-10 text-primary" />
            </div>
          </div>

          <h3 className="text-2xl font-bold text-zinc-900 dark:text-white text-center mb-3">
            Your TON rewards are ready 🎉
          </h3>

          <div className="rounded-2xl bg-zinc-50 dark:bg-white/5 border border-zinc-200 dark:border-white/10 p-4 mb-6 space-y-2">
            <p className="text-sm text-zinc-700 dark:text-zinc-200 flex items-center gap-2"><TonIcon className="w-4 h-4 text-primary" />Join bonus: <span className="font-bold">+0.01 TON</span></p>
            <p className="text-sm text-zinc-700 dark:text-zinc-200 flex items-center gap-2"><TonIcon className="w-4 h-4 text-primary" />First game played: <span className="font-bold">+0.02 TON</span></p>
            <p className="text-sm text-zinc-700 dark:text-zinc-200 flex items-center gap-2"><TonIcon className="w-4 h-4 text-primary" />First game within 1 hour: <span className="font-bold">+0.01 TON</span></p>
          </div>

          <div className="flex gap-3">
            <button
              onClick={handleSkip}
              disabled={isSkipping}
              className="flex-1 py-3 px-4 rounded-xl font-bold bg-white dark:bg-surface-dark border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              {isSkipping ? 'Skipping...' : 'Skip Tutorial'}
            </button>
            <button
              onClick={() => setShowBonusIntro(false)}
              className="flex-1 py-3 px-4 rounded-xl font-bold text-zinc-900 bg-primary hover:bg-primary/90 transition-colors"
            >
              Start Tour
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-surface-dark rounded-3xl p-8 max-w-sm mx-4 shadow-2xl animate-in fade-in zoom-in duration-300">
        {/* Close button */}
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-sm font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
            Tutorial {currentStep + 1} of {steps.length}
          </h2>
          <button
            onClick={handleSkip}
            disabled={isSkipping}
            className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors disabled:opacity-50"
          >
            {isSkipping ? 'Skipping...' : 'Skip Tutorial'}
          </button>
        </div>

        {/* Icon */}
        <div className="flex justify-center mb-6">
          <div className="w-20 h-20 rounded-full bg-primary/10 dark:bg-primary/5 flex items-center justify-center">
            <span className="material-symbols-outlined text-5xl text-primary">{step.icon}</span>
          </div>
        </div>

        {/* Title */}
        <h3 className="text-2xl font-bold text-zinc-900 dark:text-white text-center mb-3">
          {step.title}
        </h3>

        {/* Description */}
        <p className="text-center text-zinc-600 dark:text-zinc-400 mb-8 leading-relaxed">
          {step.description}
        </p>

        {/* Progress bars */}
        <div className="flex gap-1 mb-6 justify-center">
          {steps.map((_, index) => (
            <div
              key={index}
              className={`h-1.5 rounded-full transition-all ${
                index === currentStep
                  ? 'w-6 bg-primary'
                  : index < currentStep
                  ? 'w-3 bg-primary/50'
                  : 'w-3 bg-zinc-200 dark:bg-white/10'
              }`}
            />
          ))}
        </div>

        {/* Navigation buttons */}
        <div className="flex gap-3">
          {currentStep > 0 && (
            <button
              onClick={() => setCurrentStep(currentStep - 1)}
              className="flex-1 py-3 px-4 rounded-xl font-bold bg-white dark:bg-surface-dark border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors"
            >
              Back
            </button>
          )}
          <button
            onClick={handleNext}
            disabled={isCompleting}
            className={`flex-1 py-3 px-4 rounded-xl font-bold text-zinc-900 transition-colors disabled:opacity-50 ${
              currentStep === steps.length - 1
                ? 'bg-green-500 hover:bg-green-600'
                : 'bg-primary hover:bg-primary/90'
            }`}
          >
            {isCompleting ? 'Completing...' : currentStep === steps.length - 1 ? 'Start Playing!' : 'Next'}
          </button>
        </div>

        {/* Fun fact */}
        <p className="text-xs text-zinc-500 dark:text-zinc-500 text-center mt-6 italic">
          💡 Solve puzzles faster to earn bonus coins!
        </p>
      </div>
    </div>
  )
}

export default OnboardingTour
