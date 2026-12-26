
import { useState } from 'react';
import { api, formData } from '../api.js';

const REACTIONS = [
  '🔥 What a shot!',
  '👏 Great bowling!',
  '😱 Unbelievable!'
];

export default function Chat({ messages, run , matchId}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const post = message => {
    if (!message.trim() || sending) return;

    run(async () => {
      setSending(true);
      try {
        await api(`/matches/${encodeURIComponent(matchId)}/chat`, {
  text: message
});
      } finally {
        setSending(false);
      }
    });
  };

  const send = e => {
    e.preventDefault();

    const { text: message } = formData(e);
    if (!message?.trim() || sending) return;

    run(async () => {
      setSending(true);
      try {
        await api(`/matches/${encodeURIComponent(matchId)}/chat`, {
  text: message
});
        setText('');
      } finally {
        setSending(false);
      }
    });
  };

  return (
    <section className="box fan-chat">

      <div className="chat-heading">
        <div>
          <span className="chat-eyebrow">COMMUNITY</span>
          <h2>Fan Stand</h2>
          <p>Share the excitement with fellow fans.</p>
        </div>

        <div className="chat-live">
          <i />
          LIVE
        </div>
      </div>

      <div className="chat-reactions">
        {REACTIONS.map(reaction => (
          <button
            key={reaction}
            disabled={sending}
            onClick={() => post(reaction)}
          >
            {reaction}
          </button>
        ))}
      </div>

      <div className="chat-messages" aria-live="polite">
        {!messages.length ? (
          <div className="chat-empty">
            <span>💬</span>
            <h3>The fan stand is quiet!</h3>
            <p>Be the first to cheer for your team.</p>
          </div>
        ) : (
          messages.map((m, i) => (
            <div className="chat-message" key={m.id ?? i}>
              <div className="chat-user-avatar">
                {(m.name || 'F')[0].toUpperCase()}
              </div>

              <div className="chat-message-content">
                <strong>{m.name || 'Fan'}</strong>
                <p>{m.text}</p>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="chat-count">
        {messages.length} messages in this session
      </div>

      <form className="chat-composer" onSubmit={send}>
        <input
          name="text"
          aria-label="Chat message"
          placeholder="Cheer for your team..."
          maxLength={300}
          required
          value={text}
          onChange={e => setText(e.target.value)}
          disabled={sending}
        />

        <button
          type="submit"
          disabled={sending || !text.trim()}
        >
          {sending ? 'Sending...' : 'Send ➤'}
        </button>
      </form>

      <p className="chat-note">
        Keep the conversation respectful. Messages are subject to moderation.
      </p>

    </section>
  );
}
