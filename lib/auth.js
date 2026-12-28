const TOKEN_KEY = 'lim_token';
const USER_KEY = 'lim_user';
const REFRESH_KEY = 'lim_refresh';

export function getToken() {
  if (typeof window === 'undefined') return null;
  try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
}

export function setToken(token) {
  try {
    localStorage.removeItem(REFRESH_KEY);
    localStorage.setItem(TOKEN_KEY, token);
  } catch (e) {}
}

export function getRefreshToken() {
  try { return localStorage.getItem(REFRESH_KEY); } catch (e) { return null; }
}

export function getStoredUser() {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; }
}

export function setStoredUser(user) {
  try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (e) {}
}

// Convenience: persist both halves of a TokenPayload after login/signup/refresh.
export function storeSession({ access_token, token, refresh_token, user } = {}) {
  if (access_token || token) {
    setToken(access_token || token);
    if (refresh_token) {
      try { localStorage.setItem(REFRESH_KEY, refresh_token); } catch (e) {}
    }
  }
  if (user) setStoredUser(user);
}

export function clearTokens() {
  try {
    const wasSignedIn = localStorage.getItem(TOKEN_KEY) !== null;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(REFRESH_KEY);
    if (wasSignedIn) window.dispatchEvent(new Event('limitra-session-cleared'));
  } catch (e) {}
}
