'use client';

import { useEffect, useRef, useState } from 'react';
import Pusher from 'pusher-js';
import { apiFetch } from '@/lib/api/client';

/**
 * Subscribe to the signed-in user's private payment updates channel
 * (`private-user-payments.{userId}`). Receives instant `payment.updated`
 * events pushed by the backend when Paystack webhooks settle orders or
 * wallet deposits. Falls back to `fallbackMs` polling only while disconnected.
 */
export function usePaymentSocket(enabled, onUpdate, fallbackMs = 0) {
  const updateRef = useRef(onUpdate);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    updateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return undefined;
    }

    let active = true;
    let socket;
    let channel;
    let isSubscribed = false;

    const timer = fallbackMs > 0 ? setInterval(() => {
      if (socket?.connection?.state !== 'connected' || !isSubscribed) {
        if (active) updateRef.current?.(null);
      }
    }, fallbackMs) : null;

    apiFetch('/payments/socket')
      .then((res) => {
        const config = res?.data ?? res;
        if (!active || !config?.url || !config?.key || !config?.channel) return;
        const url = new URL(config.url);
        socket = new Pusher(config.key, {
          cluster: 'mt1',
          wsHost: url.hostname,
          wsPort: Number(url.port) || 80,
          wssPort: Number(url.port) || 443,
          wsPath: url.pathname.replace(/\/$/, ''),
          forceTLS: url.protocol === 'https:' || url.protocol === 'wss:',
          enabledTransports: ['ws', 'wss'],
          channelAuthorization: {
            customHandler: ({ socketId, channelName }, callback) => {
              apiFetch('/payments/socket/auth', {
                method: 'POST',
                body: { socket_id: socketId, channel_name: channelName },
              }).then(
                (data) => callback(null, data?.data ?? data),
                (error) => callback(error, null),
              );
            },
          },
        });

        socket.connection.bind('disconnected', () => {
          isSubscribed = false;
          if (active) setConnected(false);
        });
        socket.connection.bind('error', () => {
          isSubscribed = false;
          if (active) setConnected(false);
        });

        channel = socket.subscribe(config.channel);
        channel.bind('pusher:subscription_succeeded', () => {
          isSubscribed = true;
          if (active) setConnected(true);
        });
        channel.bind('pusher:subscription_error', () => {
          isSubscribed = false;
          if (active) setConnected(false);
        });
        channel.bind('payment.updated', (payload) => {
          if (active) updateRef.current?.(payload);
        });
      })
      .catch(() => {
        if (active) setConnected(false);
      });

    return () => {
      active = false;
      isSubscribed = false;
      if (timer) clearInterval(timer);
      if (channel && socket) {
        try { socket.unsubscribe(channel.name); } catch {}
      }
      if (socket) {
        try { socket.disconnect(); } catch {}
      }
    };
  }, [enabled, fallbackMs]);

  return { connected };
}
