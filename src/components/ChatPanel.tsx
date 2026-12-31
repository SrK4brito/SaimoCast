import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import type { ChatMessage } from '../types';

interface ChatPanelProps {
  messages: ChatMessage[];
  selfId: string;
  connected: boolean;
  onSend: (text: string) => Promise<boolean>;
  compact?: boolean;
}

function formatTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(timestamp);
  } catch {
    return '';
  }
}

export function ChatPanel({ messages, selfId, connected, onSend, compact = false }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned || sending) return;
    if (!connected) {
      setError('Sem conexão com o chat agora. Tente novamente em instantes.');
      return;
    }
    setSending(true);
    setError(null);
    const ok = await onSend(cleaned);
    setSending(false);
    if (ok) {
      setText('');
    } else {
      setError('A mensagem não foi enviada. Verifique a conexão e tente novamente.');
    }
  }

  return (
    <section className={`chat${compact ? ' chat--compact' : ''}`} aria-label="Chat da sala">
      <header className="chat__head">
        <span className="section-icon section-icon--sm" aria-hidden="true">
          <MessageCircle size={17} />
        </span>
        <div>
          <h2>Chat</h2>
          <p>Mensagens de texto curtas entre vocês. Ficam só nesta sessão.</p>
        </div>
      </header>

      <div className="chat__list" ref={listRef} role="log" aria-live="polite" aria-relevant="additions" tabIndex={0}>
        {messages.length === 0 ? (
          <p className="chat__empty">
            Nenhuma mensagem ainda. Combinem o volume, escolham o vídeo ou mandem um “oi”.
          </p>
        ) : (
          messages.map((message) => {
            const mine = message.senderId === selfId;
            return (
              <article key={message.id} className={`chat-msg${mine ? ' chat-msg--mine' : ''}`}>
                <header className="chat-msg__meta">
                  <span className="chat-msg__author">{mine ? 'Você' : message.authorName}</span>
                  <time className="chat-msg__time" dateTime={new Date(message.sentAt).toISOString()}>
                    {formatTime(message.sentAt)}
                  </time>
                </header>
                <p className="chat-msg__text">{message.text}</p>
              </article>
            );
          })
        )}
      </div>

      <form className="chat__form" onSubmit={handleSubmit}>
        <label className="sr-only" htmlFor="chat-input">
          Mensagem
        </label>
        <input
          id="chat-input"
          className="input chat__input"
          type="text"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            if (error) setError(null);
          }}
          placeholder={connected ? 'Escreva uma mensagem…' : 'Chat indisponível sem conexão'}
          maxLength={500}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button
          type="submit"
          className="btn btn--primary chat__send"
          disabled={!connected || sending || !text.trim()}
          aria-label="Enviar mensagem"
        >
          <Send size={17} aria-hidden="true" />
          <span>Enviar</span>
        </button>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
