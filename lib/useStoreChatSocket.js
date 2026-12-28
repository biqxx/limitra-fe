'use client';

import { useEffect, useRef } from 'react';
import Pusher from 'pusher-js';
import { apiFetch } from '@/lib/api/client';

export function useStoreChatSocket(channelName, onUpdate, fallbackMs = 0) {
  const update = useRef(onUpdate);
  useEffect(() => { update.current = onUpdate; }, [onUpdate]);

  useEffect(() => {
    if (!channelName) return;
    let active = true;
    let socket;
    let channel;
    const refresh = () => { if (active) update.current(); };

    const timer = fallbackMs ? setInterval(() => {
      if (socket?.connection.state !== 'connected' || !channel?.subscribed) refresh();
    }, fallbackMs) : null;

    apiFetch('/store-chat/socket').then((config) => {
      if (!active || !config?.url || !config?.key) return;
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
            apiFetch('/store-chat/socket/auth', {
              method: 'POST',
              body: { socket_id: socketId, channel_name: channelName },
            }).then((data) => callback(null, data), (error) => callback(error, null));
          },
        },
      });
      channel = socket.subscribe(channelName);
      channel.bind('store.message', refresh);
      channel.bind('pusher:subscription_succeeded', refresh);
    }).catch(() => { /* The HTTP refresh remains available. */ });

    return () => {
      active = false;
      if (timer) clearInterval(timer);
      socket?.unsubscribe(channelName);
      socket?.disconnect();
    };
  }, [channelName, fallbackMs]);
}
