'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons/Icon';
import { messageFrom } from '@/lib/api/errors';

export function pickMsgList(res) {
  if (Array.isArray(res)) return res;
  for (const k of ['messages', 'chat_messages', 'thread', 'data']) {
    if (Array.isArray(res?.[k])) return res[k];
  }
  return [];
}

export function normalizeChatMessage(m, meId) {
  const senderId = m?.sender_id ?? m?.user_id ?? m?.author_id ?? m?.sender?.id;
  return {
    id: m?.id ?? `${Math.random()}`,
    text: m?.body ?? m?.message ?? m?.text ?? m?.content ?? '',
    mine: meId != null && senderId != null && String(senderId) === String(meId),
    date: m?.created_at ?? m?.date ?? null,
  };
}

export function normalizeConvoSummary(conversation) {
  const customer = conversation.customer ?? conversation.user;
  const profile = customer?.profile;
  const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ');
  const latest = conversation.latest_message;
  return {
    id: conversation.id ?? conversation.conversation_id,
    customer: conversation.customer_name || name || customer?.name || customer?.username || 'Customer',
    preview: conversation.last_message || conversation.preview || latest?.body || latest?.message || latest?.text || '',
    unread: Number(conversation.owner_unread_count ?? conversation.unread_count ?? conversation.unread ?? 0),
  };
}

export function ChatThread({ messages, onSend, sending, placeholder = 'Type a message…' }) {
  const [text, setText] = useState('');
  const endRef = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);

  const submit = async (e) => {
    e.preventDefault();
    const v = text.trim();
    if (!v || sending) return;
    if (await onSend(v)) setText((draft) => draft.trim() === v ? '' : draft);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 2px' }}>
        {messages.length === 0 && <p className="muted" style={{ textAlign: 'center', padding: 20 }}>No messages yet — say hello!</p>}
        {messages.map((m) => (
          <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
            <div style={{
              maxWidth: '78%',
              background: m.mine ? 'var(--primary)' : 'var(--surface-2)',
              color: m.mine ? '#fff' : 'inherit',
              borderRadius: 'var(--r-md)',
              padding: '8px 12px',
              fontSize: 13.5,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}>{m.text}</div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form onSubmit={submit} className="row" style={{ gap: 8, marginTop: 10, flex: 'none' }}>
        <input className="input" style={{ flex: 1 }} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={placeholder} />
        <button className="adm-btn primary" type="submit" disabled={!text.trim() || sending} aria-label="Send"><Icon name="send" size={15} /></button>
      </form>
    </div>
  );
}

export function StoreChatThread({ api, target, userId, toast, owner = false, placeholder }) {
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState('loading');
  const [retry, setRetry] = useState(0);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    let active = true;
    let timer;
    let loaded = false;
    const poll = async () => {
      if (!sendingRef.current) {
        const requestRevision = revision.current;
        try {
          const response = await api.getChat(target);
          if (active && requestRevision === revision.current) {
            const conversation = response?.conversation || response;
            setMessages(pickMsgList(conversation).map((message) => normalizeChatMessage(message, userId)));
            setStatus('ready');
            loaded = true;
          }
        } catch {
          if (active && !loaded) setStatus('error');
        }
      }
      if (active && loaded) timer = setTimeout(poll, 10000);
    };
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, [api, target, userId, retry]);

  const send = async (body) => {
    if (sendingRef.current || status !== 'ready') return false;
    sendingRef.current = true;
    setSending(true);
    revision.current += 1;
    try {
      const response = owner ? await api.replyChat(target, { body }) : await api.sendChatMessage(target, { body });
      setMessages((current) => [...current, normalizeChatMessage(response, userId)]);
      return true;
    } catch (error) {
      toast(messageFrom(error));
      return false;
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  if (status === "loading") return <p className="muted" style={{ margin: "auto" }}>Loading conversation...</p>;
  if (status === "error") return (
    <div style={{ margin: "auto" }}>
      <p role="alert">Could not load this conversation.</p>
      <button className="adm-btn ghost" onClick={() => { setStatus("loading"); setRetry((count) => count + 1); }}>Retry</button>
    </div>
  );
  return <ChatThread messages={messages} onSend={send} sending={sending} placeholder={placeholder} />;
}
