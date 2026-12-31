import { Crown, ListVideo, Play, Plus, SkipForward, X } from 'lucide-react';
import type { MediaSelection } from '../types';
import type { RoomSession } from '../hooks/useRoomSession';
import { mediaKey } from '../lib/queue';

interface QueuePanelProps {
  session: RoomSession;
}

function providerName(media: MediaSelection): string {
  if (media.provider === 'youtube') return 'YouTube';
  if (media.provider === 'vimeo') return 'Vimeo';
  return 'Mídia direta';
}

function queueVoteMessage(
  hasVoted: boolean,
  presentVotes: number,
  needed: number,
  partnerName: string,
): string {
  if (hasVoted) {
    return needed > 1
      ? `Você votou para pular. Aguardando ${partnerName}.`
      : 'Seu voto já libera o próximo vídeo.';
  }
  if (presentVotes > 0) {
    return needed > 1
      ? `${partnerName} votou para pular. Falta o seu voto.`
      : `${presentVotes} de ${needed} votaram para pular.`;
  }
  return needed > 1
    ? 'Todos na sala precisam votar para pular o vídeo atual.'
    : 'Com só você na sala, seu voto já pula o vídeo atual.';
}

export function QueuePanel({ session }: QueuePanelProps) {
  const { queue, media } = session;
  const hasCurrent = Boolean(media);
  const hasNext = queue.items.length > 0;

  const currentKey = mediaKey(media);
  const activeVotes = currentKey && queue.votesFor === currentKey ? queue.votes : [];
  const presentIds = session.presenceUsers.map((user) => user.userId);
  if (!presentIds.includes(session.selfId)) presentIds.push(session.selfId);
  const presentVotes = activeVotes.filter((id) => presentIds.includes(id));
  const hasVoted = activeVotes.includes(session.selfId);
  const needed = Math.max(1, presentIds.length);
  const canSkip = hasCurrent && hasNext;
  const partnerName = session.otherUser?.name ?? 'a outra pessoa';
  const voteMessage = canSkip ? queueVoteMessage(hasVoted, presentVotes.length, needed, partnerName) : null;

  return (
    <section className="queue-panel" aria-labelledby="queue-title">
      <header className="queue-panel__head">
        <div className="queue-panel__title">
          <span className="queue-panel__icon" aria-hidden="true">
            <ListVideo size={18} />
          </span>
          <div>
            <h3 id="queue-title">Fila de vídeos</h3>
            <p>
              {hasNext
                ? `${queue.items.length} ${queue.items.length === 1 ? 'vídeo esperando' : 'vídeos esperando'} para tocar.`
                : 'Os próximos vídeos aparecem aqui, em ordem.'}
            </p>
          </div>
        </div>
        <span className="pill pill--soft">{queue.items.length} na fila</span>
      </header>

      {!hasNext ? (
        <div className="inline-empty">
          <p>Nenhum vídeo na fila.</p>
          <p className="muted">
            {hasCurrent
              ? 'Quando o vídeo atual terminar, a reprodução para. Adicione mais vídeos para assistir em sequência.'
              : 'Adicione vídeos para montar a fila da noite.'}
          </p>
          <button type="button" className="btn btn--secondary btn--sm queue-add" onClick={() => session.changeMode('link')}>
            <Plus size={16} aria-hidden="true" />
            Adicionar vídeo
          </button>
        </div>
      ) : (
        <>
          {!hasCurrent && (
            <div className="queue-start">
              <p>Comece pelo primeiro vídeo da fila.</p>
              <button type="button" className="btn btn--primary btn--sm" onClick={() => session.playFirstFromQueue()}>
                <Play size={16} fill="currentColor" aria-hidden="true" />
                Reproduzir primeiro da fila
              </button>
            </div>
          )}

          <ol className="queue-list">
            {queue.items.map((item, index) => (
              <li key={item.id} className="queue-item">
                <span className="queue-item__pos" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="queue-item__info">
                  <strong title={item.media.title}>{item.media.title}</strong>
                  <span>
                    {providerName(item.media)} · adicionado por {item.addedByName}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn queue-item__remove"
                  onClick={() => session.removeFromQueue(item.id)}
                  aria-label={`Remover ${item.media.title} da fila`}
                  title="Remover da fila"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}

      {hasCurrent && (
        <div className="queue-controls">
          <div className="queue-actions">
            <button
              type="button"
              className="btn btn--secondary btn--sm queue-vote"
              onClick={() => session.voteSkip()}
              disabled={!canSkip}
              aria-pressed={hasVoted}
              title={canSkip ? 'Votar para pular o vídeo atual' : 'Adicione um vídeo à fila para poder pular o atual'}
            >
              <SkipForward size={16} aria-hidden="true" />
              {hasVoted ? 'Cancelar voto' : 'Votar para pular'}
            </button>
            {session.isHost && (
              <button
                type="button"
                className="btn btn--ghost btn--sm queue-force"
                onClick={() => session.forceSkip()}
                disabled={!canSkip}
                title={
                  canSkip
                    ? 'Pular para o próximo vídeo agora (somente anfitrião)'
                    : 'Adicione um vídeo à fila para poder pular o atual'
                }
              >
                <Crown size={16} aria-hidden="true" />
                Forçar skip
              </button>
            )}
          </div>
          {voteMessage && (
            <p className="queue-vote-status" role="status">
              {voteMessage}
            </p>
          )}
          {hasCurrent && !hasNext && (
            <p className="queue-vote-status">Adicione um vídeo à fila para liberar a votação e o skip.</p>
          )}
        </div>
      )}
    </section>
  );
}
