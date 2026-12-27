const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function storeAuth(token, user) {
  try {
    if (token && user) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    cache: 'no-store',
    ...options,
    headers,
  });

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  }

  if (!res.ok) {
    const msg = data?.error || `Request failed (${res.status})`;
    throw new ApiError(res.status, msg, data);
  }

  return data;
}

export const api = {
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  getMatches: () => request('/api/matches'),
  getBalls: (matchId = 'demo', since = 0) => request(`/api/matches/${matchId}/balls?since=${since}`),
  submitPrediction: (matchId = 'demo', payload) =>
    request(`/api/matches/${matchId}/predictions`, { method: 'POST', body: JSON.stringify(payload) }),
  getMyPredictions: (matchId = 'demo') => request(`/api/matches/${matchId}/predictions/me`),
  getLeaderboard: (matchId = 'demo') => request(`/api/matches/${matchId}/leaderboard`),
  getChat: (matchId = 'demo') => request(`/api/matches/${matchId}/chat`),
  sendChat: (matchId = 'demo', text) =>
    request(`/api/matches/${matchId}/chat`, { method: 'POST', body: JSON.stringify({ text }) }),
  askMatch: (matchId = 'demo', question) =>
    request(`/api/matches/${matchId}/ask`, { method: 'POST', body: JSON.stringify({ question }) }),
};
