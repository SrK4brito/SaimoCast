import type { MediaSelection, QueueItem, WatchQueueState } from '../types';

export const MAX_QUEUE_ITEMS = 50;
export const MAX_MEDIA_KEY_LENGTH = 4096;

/** Identifica um vídeo pela origem e pelo endereço normalizado. */
export function mediaKey(media: MediaSelection | null | undefined): string {
  if (!media) return '';
  return `${media.provider}|${media.providerId ?? ''}|${media.providerHash ?? ''}|${media.url}`;
}

export function emptyQueueState(ownerId = 'local'): WatchQueueState {
  return {
    version: 0,
    updatedBy: ownerId,
    items: [],
    votes: [],
    votesFor: '',
  };
}

/**
 * Resolve duas versões da fila: vence a versão maior; no empate, o maior
 * `updatedBy` (ordem lexicográfica) — assim os dois lados convergem para o
 * mesmo estado mesmo recebendo atualizações concorrentes fora de ordem.
 */
export function mergeQueueState(current: WatchQueueState, incoming: WatchQueueState): WatchQueueState {
  if (incoming.version > current.version) return incoming;
  if (incoming.version < current.version) return current;
  if (incoming.updatedBy > current.updatedBy) return incoming;
  return current;
}

export function queueContainsMedia(state: WatchQueueState, key: string): boolean {
  if (!key) return false;
  return state.items.some((item) => mediaKey(item.media) === key);
}

export function appendQueueItem(state: WatchQueueState, item: QueueItem): WatchQueueState | null {
  if (state.items.length >= MAX_QUEUE_ITEMS) return null;
  if (state.items.some((existing) => existing.id === item.id)) return state;
  return {
    ...state,
    version: state.version + 1,
    updatedBy: item.addedById,
    items: [...state.items, item],
  };
}

export function removeQueueItem(state: WatchQueueState, itemId: string, actorId: string): WatchQueueState {
  if (!state.items.some((item) => item.id === itemId)) return state;
  return {
    ...state,
    version: state.version + 1,
    updatedBy: actorId,
    items: state.items.filter((item) => item.id !== itemId),
  };
}

/** Liga/desliga o voto de pular o vídeo atual. */
export function toggleSkipVote(state: WatchQueueState, currentKey: string, voterId: string): WatchQueueState {
  const baseVotes = state.votesFor === currentKey ? state.votes : [];
  const hasVoted = baseVotes.includes(voterId);
  const votes = hasVoted ? baseVotes.filter((id) => id !== voterId) : [...baseVotes, voterId];
  return {
    ...state,
    version: state.version + 1,
    updatedBy: voterId,
    votes,
    votesFor: currentKey,
  };
}

/** Verifica se todos os participantes presentes já votaram para pular. */
export function hasPassedSkipVote(state: WatchQueueState, currentKey: string, voterIds: string[]): boolean {
  if (!currentKey) return false;
  if (state.votesFor !== currentKey) return false;
  if (state.items.length === 0) return false;
  if (voterIds.length === 0) return false;
  if (state.votes.length === 0) return false;
  return voterIds.every((id) => state.votes.includes(id));
}

/** Tira o próximo vídeo da fila e devolve o novo estado (votos zerados). */
export function computeQueueAdvance(
  state: WatchQueueState,
  actorId: string,
): { next: MediaSelection | null; queue: WatchQueueState } {
  const next = state.items[0]?.media ?? null;
  return {
    next,
    queue: {
      version: state.version + 1,
      updatedBy: actorId,
      items: state.items.slice(1),
      votes: [],
      votesFor: '',
    },
  };
}
