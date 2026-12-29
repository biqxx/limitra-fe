import { apiFetch } from './client';

const BASE = '/admin/settings/ai-recategorize';

export const aiRecategorizeApi = {
  listRuns: () => apiFetch(`${BASE}/runs`),
  startRun: (body) => apiFetch(`${BASE}/runs`, { method: 'POST', body }),
  getRun: (runId) => apiFetch(`${BASE}/runs/${runId}`),
  cancelRun: (runId) => apiFetch(`${BASE}/runs/${runId}/cancel`, { method: 'POST' }),
  listSuggestions: (runId, params) => apiFetch(`${BASE}/runs/${runId}/suggestions`, { params }),
  reviewSuggestion: (runId, suggestionId, status) =>
    apiFetch(`${BASE}/runs/${runId}/suggestions/${suggestionId}`, { method: 'PATCH', body: { status } }),
  bulkReview: (runId, body) =>
    apiFetch(`${BASE}/runs/${runId}/suggestions/bulk-review`, { method: 'POST', body }),
  applyRun: (runId, body) =>
    apiFetch(`${BASE}/runs/${runId}/apply`, { method: 'POST', body, timeoutMs: 60000 }),
  rollbackRun: (runId) =>
    apiFetch(`${BASE}/runs/${runId}/rollback`, { method: 'POST', timeoutMs: 60000 }),
};

const QUEUE_BASE = '/admin/settings/product-update-queue';

export const bulkUpdateQueueApi = {
  getStatus: () => apiFetch(`${QUEUE_BASE}/status`),
  enqueueAll: (body) => apiFetch(`${QUEUE_BASE}/enqueue-all`, { method: 'POST', body, timeoutMs: 60000 }),
  retryFailed: () => apiFetch(`${QUEUE_BASE}/retry-failed`, { method: 'POST', timeoutMs: 30000 }),
  clearPending: (body = {}) => apiFetch(`${QUEUE_BASE}/clear-pending`, { method: 'POST', body, timeoutMs: 30000 }),
};
