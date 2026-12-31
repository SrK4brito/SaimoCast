import { Check, Crown, LoaderCircle, UserRound, WifiOff } from 'lucide-react';
import type { ConnectionStatus, PresencePayload } from '../types';

interface ParticipantsProps {
  selfId: string;
  selfName: string;
  users: PresencePayload[];
  connection: ConnectionStatus;
  partnerLost: boolean;
  lastPartnerName: string | null;
}

export const MAX_ROOM_PARTICIPANTS = 4;

const AVATAR_TONES = ['self', 'partner', 'third', 'fourth'];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Participants({
  selfId,
  selfName,
  users,
  connection,
  partnerLost,
  lastPartnerName,
}: ParticipantsProps) {
  const self = users.find((user) => user.userId === selfId) ?? null;
  const others = users.filter((user) => user.userId !== selfId);
  const onlineCount = others.length + 1;
  const emptySlots = Math.max(0, MAX_ROOM_PARTICIPANTS - onlineCount);
  const waiting = others.length === 0 && (partnerLost || connection === 'connecting' || connection === 'reconnecting');
  const waitingName = lastPartnerName ?? 'A outra pessoa';
  const connectionLost = connection === 'disconnected';

  return (
    <ul className="participants" aria-label={`Participantes da sala (${onlineCount} de ${MAX_ROOM_PARTICIPANTS})`}>
      <li className="participant">
        <span className={`avatar avatar--${AVATAR_TONES[0]}`} aria-hidden="true">
          {initials(selfName)}
        </span>
        <span className="participant__text">
          <span className="participant__name">
            {selfName}
            <span className="participant__you"> (você)</span>
          </span>
          <span className="participant__meta">
            <Check size={13} aria-hidden="true" />
            {self?.role === 'host' || !self ? 'Anfitrião da sala' : 'Na sala'}
          </span>
        </span>
      </li>

      {others.map((other, index) => (
        <li key={other.userId} className="participant">
          <span className={`avatar avatar--${AVATAR_TONES[(index + 1) % AVATAR_TONES.length]}`} aria-hidden="true">
            {initials(other.name)}
          </span>
          <span className="participant__text">
            <span className="participant__name">
              {other.name}
              {other.role === 'host' && (
                <span className="participant__crown" title="Anfitrião">
                  <Crown size={13} aria-hidden="true" />
                  <span className="sr-only">Anfitrião</span>
                </span>
              )}
            </span>
            <span className="participant__meta participant__meta--online">
              <span className="dot dot--online" aria-hidden="true" />
              Na sala
            </span>
          </span>
        </li>
      ))}

      {Array.from({ length: emptySlots }).map((_, slot) => {
        const isFirstEmpty = others.length === 0 && slot === 0;
        const showWaiting = isFirstEmpty && waiting;
        const showDisconnected = isFirstEmpty && !waiting && connectionLost;
        return (
          <li key={`empty-${slot}`} className="participant participant--empty">
            <span className="avatar avatar--empty" aria-hidden="true">
              {showDisconnected ? (
                <WifiOff size={18} />
              ) : showWaiting && connection !== 'waiting' ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <UserRound size={18} />
              )}
            </span>
            <span className="participant__text">
              <span className="participant__name">
                {showWaiting || showDisconnected ? waitingName : 'Vaga livre'}
              </span>
              <span className="participant__meta">
                {showDisconnected
                  ? 'Sem conexão com a sala'
                  : showWaiting
                    ? 'Reconectando…'
                    : 'Aguardando alguém entrar'}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
