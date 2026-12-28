import { API_BASE_URL } from './config';
import { getToken, getRefreshToken, storeSession, clearTokens } from '@/lib/auth';

// `errors` is the field-level validation payload from an ErrorResponse (nullable).
export class ApiError extends Error {
  constructor(message, status, errors) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

const REFRESH_PATH = '/refresh';
const SESSION_REFRESH_PATH = '/auth/session/refresh';
let refreshInFlight = null;
let lastRotation = null;

function tokenClaims(token) {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
}

function tokenExpiresSoon(token) {
  const exp = tokenClaims(token)?.exp;
  return Number.isFinite(exp) && exp * 1000 - Date.now() < 120000;
}

async function tryRefreshToken(token = getToken()) {
  if (!token) return null;
  if (token !== getToken()) return null;
  if (refreshInFlight?.token === token) return refreshInFlight.promise;
  const request = { token };
  const rotate = async () => {
    const current = getToken();
    if (current !== token) {
      const oldSession = tokenClaims(token)?.sid;
      return oldSession && tokenClaims(current)?.sid === oldSession ? current : null;
    }
    const credential = getRefreshToken();
    const res = await fetch(API_BASE_URL + (credential ? SESSION_REFRESH_PATH : REFRESH_PATH), {
      method: 'POST',
      headers: credential ? { 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      ...(credential ? { body: JSON.stringify({ refresh_token: credential }) } : {}),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const payload = await res.json().catch(() => null);
    const data = payload?.data;
    if (data?.access_token && getToken() === token) {
      storeSession(data);
      lastRotation = { token, next: data.access_token };
      return data.access_token;
    }
    return null;
  };
  request.promise = (globalThis.navigator?.locks
    ? globalThis.navigator.locks.request('limitra-session-refresh', rotate)
    : rotate())
      .catch(() => null)
      .finally(() => { if (refreshInFlight === request) refreshInFlight = null; });
  refreshInFlight = request;
  return request.promise;
}

export async function apiFetch(path, { method = 'GET', body, params, auth = true, headers = {}, responseType, timeoutMs = 20000, cache, _retried = false } = {}) {
  const url = new URL(path.startsWith('http') ? path : `${API_BASE_URL}${path}`);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    });
  }

  const hasBody = body !== undefined;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  // Omit Content-Type on bodyless GET/HEAD/DELETE requests so cross-origin public
  // reads stay CORS-simple and avoid an extra OPTIONS preflight round-trip.
  const finalHeaders = (!hasBody || isFormData) ? { ...headers } : { 'Content-Type': 'application/json', ...headers };
  const canRefresh = auth && !_retried && path !== REFRESH_PATH && path !== SESSION_REFRESH_PATH && path !== '/login';
  let token = auth ? getToken() : null;
  let refreshedBeforeRequest = false;
  if (canRefresh && token && tokenExpiresSoon(token)) {
    const refreshed = await tryRefreshToken(token);
    refreshedBeforeRequest = Boolean(refreshed);
    if (refreshed && getToken() === refreshed) token = refreshed;
  }
  if (token) finalHeaders.Authorization = `Bearer ${token}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const effectiveTimeout = Number(timeoutMs) > 0 ? Number(timeoutMs) : 20000;
  const timer = controller ? setTimeout(() => controller.abort(), effectiveTimeout) : null;
  const effectiveCache = cache ?? (method === 'GET' && !token ? 'default' : 'no-store');
  let res;
  try {
    res = await fetch(url.toString(), {
      method,
      headers: finalHeaders,
      body: !hasBody ? undefined : (isFormData ? body : JSON.stringify(body)),
      cache: effectiveCache,
      signal: controller?.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError('Request timed out. Please check your connection and try again.', 408);
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (canRefresh && res.status === 401 && token) {
    const current = getToken();
    const replacement = current && lastRotation?.token === token && lastRotation.next === current
      ? current
      : current === token && !refreshedBeforeRequest ? await tryRefreshToken(token) : null;
    if (replacement && getToken() === replacement) {
      return apiFetch(path, { method, body, params, auth, headers, responseType, _retried: true });
    }
  }

  if (responseType === 'blob' && res.ok) return res.blob();
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await res.json().catch(() => null) : await res.text();

  const ok = res.ok && (!isJson || payload?.success !== false);
  if (!ok) {
    const inactiveAccount = res.status === 403 && ['ACCOUNT_SUSPENDED', 'ACCOUNT_DEACTIVATED'].includes(payload?.code);
    if ((res.status === 401 || inactiveAccount) && token && getToken() === token) clearTokens();
    throw new ApiError(payload?.message || res.statusText, res.status, payload?.errors);
  }
  return isJson ? payload?.data : payload;
}
