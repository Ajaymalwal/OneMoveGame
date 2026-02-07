let activeMeasurementId = null

export const initAnalytics = (measurementId) => {
  activeMeasurementId = measurementId
  try {
    if (typeof window === 'undefined') return
    if (typeof window.gtag === 'function' && measurementId) {
      window.gtag('config', measurementId, { send_page_view: false })
    }
  } catch (error) {
    console.error('Analytics init failed:', error)
  }
}

export const setAnalyticsUser = (userId, properties = {}) => {
  try {
    if (typeof window === 'undefined') return
    if (typeof window.gtag === 'function') {
      if (userId) {
        window.gtag('set', { user_id: userId })
      }
      if (Object.keys(properties).length > 0) {
        window.gtag('set', 'user_properties', properties)
      }
      return
    }

    if (window.analytics && typeof window.analytics.identify === 'function') {
      window.analytics.identify(userId, properties)
      return
    }
  } catch (error) {
    console.error('Analytics identify failed:', error)
  }
}

export const trackScreen = (screenName, extras = {}) => {
  try {
    if (typeof window === 'undefined') return
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'screen_view', {
        screen_name: screenName,
        ...extras
      })
      return
    }
    if (process.env.NODE_ENV === 'development') {
      console.log('[analytics]', 'screen_view', { screenName, ...extras })
    }
  } catch (error) {
    console.error('Analytics screen tracking failed:', error)
  }
}

export const trackEvent = (name, payload = {}) => {
  try {
    if (typeof window === 'undefined') return

    if (typeof window.gtag === 'function') {
      window.gtag('event', name, payload)
      return
    }

    if (window.analytics && typeof window.analytics.track === 'function') {
      window.analytics.track(name, payload)
      return
    }

    if (process.env.NODE_ENV === 'development') {
      console.log('[analytics]', name, payload)
    }
  } catch (error) {
    console.error('Analytics tracking failed:', error)
  }
}
