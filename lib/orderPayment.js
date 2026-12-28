import { paymentsApi } from '@/lib/api/endpoints';

export const isPaid = (status) => ['success', 'successful', 'succeeded', 'completed', 'paid'].includes(status);
export const paymentFailed = (status) => ['failed', 'abandoned', 'cancelled', 'canceled', 'reversed', 'error'].includes(status);

export async function startOrderPayment(order, savedCardId) {
  const existing = order.payment;
  if (existing && !paymentFailed(existing.status)) {
    if (existing.reference) {
      const latest = await paymentsApi.statusByReference(existing.reference);
      if (!paymentFailed(latest.status)) return { ...existing, ...latest };
    } else {
      return existing;
    }
  }

  const callbackUrl = new URL('/payment/callback', window.location.origin);
  callbackUrl.searchParams.set('kind', 'order');
  callbackUrl.searchParams.set('order_id', order.id);
  const data = {
    order_id: order.id,
    method: order.payment_method,
    ...(savedCardId ? { saved_card_id: savedCardId } : {}),
    callback_url: callbackUrl.toString(),
  };
  const storageKey = `lim_payment:${order.id}:${existing?.id ?? 'first'}:${savedCardId ?? 'new-card'}`;
  let key = sessionStorage.getItem(storageKey);
  if (!key) {
    key = crypto.randomUUID();
    sessionStorage.setItem(storageKey, key);
  }
  try {
    const payment = existing?.id && ['failed', 'abandoned'].includes(existing.status)
      ? await paymentsApi.retry(existing.id, data, key)
      : await paymentsApi.initialize(data, key);
    if (paymentFailed(payment.status)) sessionStorage.removeItem(storageKey);
    return payment;
  } catch (error) {
    if (error.status >= 400 && error.status < 500) sessionStorage.removeItem(storageKey);
    throw error;
  }
}

export function paymentRedirect(payment) {
  if (!payment.authorization_url || isPaid(payment.status) || paymentFailed(payment.status)) return false;
  try {
    const url = new URL(payment.authorization_url);
    if (url.protocol !== 'https:') return false;
    window.location.assign(url.href);
    return true;
  } catch {
    return false;
  }
}
