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
