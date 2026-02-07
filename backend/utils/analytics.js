const MEASUREMENT_ID = process.env.GA_MEASUREMENT_ID || '';
const API_SECRET = process.env.GA_API_SECRET || '';

const buildClientId = (userId) => {
  if (userId) return `${userId}.server`;
  return `server.${Date.now()}`;
};

export const trackServerEvent = async (name, params = {}, userId) => {
  if (!MEASUREMENT_ID || !API_SECRET) {
    if (process.env.NODE_ENV === 'development') {
      console.log('[analytics]', name, params, userId);
    }
    return { ok: false, reason: 'not_configured' };
  }

  try {
    const body = {
      client_id: buildClientId(userId),
      user_id: userId ? String(userId) : undefined,
      events: [
        {
          name,
          params
        }
      ]
    };

    const response = await fetch(
      `https://www.google-analytics.com/mp/collect?measurement_id=${MEASUREMENT_ID}&api_secret=${API_SECRET}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }
    );

    return { ok: response.ok };
  } catch (error) {
    console.error('Analytics server event failed:', error);
    return { ok: false, reason: error.message };
  }
};
