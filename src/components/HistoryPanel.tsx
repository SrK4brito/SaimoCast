import { useEffect, useRef, useState } from 'react';
import { History, Plus } from 'lucide-react';
import type { MediaSelection, WatchHistoryItem } from '../types';
import type { RoomSession } from '../hooks/useRoomSession';
import { mediaKey } from '../lib/queue';

interface HistoryPanelProps {
  session: RoomSession;
}

interface HistoryFeedback {
  key: string;
  text: string;
  tone: 'ok' | 'danger';
}

function providerName(media: MediaSelection): string {
  if (media.provider === 'youtube') return 'YouTube';
  if (media.provider === 'vimeo') return 'Vimeo';
  return 'Mídia direta';
}

function formatWatchedAt(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(timestamp);
  } catch {
    return '';
  }
}

export function HistoryPanel({ session }: HistoryPanelProps) {
  const { history } = session;
  const currentKey = mediaKey(session.media);
  const queuedKeys = new Set(session.queue.items.map((item) => mediaKey(item.media)));
  const [feedback, setFeedback] = useState<HistoryFeedback | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!feedback) return;
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    const current = feedback;
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback((value) => (value === current ? null : value));
    }, 3500);
    return () => {
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    };
  }, [feedback]);

  function handleAddToQueue(item: WatchHistoryItem) {
    const result = session.addToQueue({ title: item.media.title, url: item.media.url });
    if (result.ok) {
      setFeedback({ key: item.mediaKey, text: 'Adicionado ao fim da fila.', tone: 'ok' });
    } else {
      setFeedback({ key: item.mediaKey, text: result.error, tone: 'danger' });
    }
  }

  return (
    <section className="panel side-panel history-panel" aria-labelledby="history-title">
      <header className="side-panel__head">
        <h2 id="history-title">
          <History size={16} aria-hidden="true" /> Vistos na sala
        </h2>
        <span className="pill pill--soft">
          {history.length} {history.length === 1 ? 'vídeo' : 'vídeos'}
        </span>
      </header>
      <p className="history-panel__hint">
        Histórico de vídeos sincronizados vistos nesta sala. Fica guardado enquanto a sala existir, some quando
        ela for encerrada e qualquer vídeo pode voltar para a fila.
      </p>

      {history.length === 0 ? (
        <p className="history-empty">
          Nenhum vídeo sincronizado visto ainda. Quando um vídeo começar a tocar no modo Vídeo, ele aparece aqui.
        </p>
      ) : (
        <ol className="history-list">
          {history.map((item, index) => {
            const isCurrent = currentKey !== '' && item.mediaKey === currentKey;
            const isQueued = queuedKeys.has(item.mediaKey);
            const watchedAt = formatWatchedAt(item.watchedAt);
            const itemFeedback = feedback?.key === item.mediaKey ? feedback : null;
            return (
              <li key={item.mediaKey} className={`history-item${isCurrent ? ' is-current' : ''}`}>
                <span className="history-item__pos" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="history-item__info">
                  <strong title={item.media.title}>{item.media.title}</strong>
                  <span>
                    {providerName(item.media)} · visto por {item.watchedByName}
                    {watchedAt ? ` às ${watchedAt}` : ''}
                  </span>
                  {isCurrent ? (
                    <span className="history-item__now">Tocando agora</span>
                  ) : isQueued ? (
                    <span className="history-item__queued">Já está na fila</span>
                  ) : (
                    <button
                      type="button"
                      className="history-item__add"
                      onClick={() => handleAddToQueue(item)}
                      title="Adicionar este vídeo ao fim da fila"
                    >
                      <Plus size={14} aria-hidden="true" />
                      Voltar para a fila
                    </button>
                  )}
                  {itemFeedback && (
                    <p
                      className={`history-item__feedback${itemFeedback.tone === 'danger' ? ' is-error' : ''}`}
                      role={itemFeedback.tone === 'danger' ? 'alert' : 'status'}
                    >
                      {itemFeedback.text}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
