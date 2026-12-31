import { describe, expect, it } from 'vitest';
import type { MediaSelection, QueueItem, WatchQueueState } from '../types';
import {
  MAX_QUEUE_ITEMS,
  appendQueueItem,
  computeQueueAdvance,
  emptyQueueState,
  hasPassedSkipVote,
  mediaKey,
  mergeQueueState,
  queueContainsMedia,
  removeQueueItem,
  toggleSkipVote,
} from './queue';

const VIDEO_A: MediaSelection = {
  provider: 'youtube',
  providerId: 'dQw4w9WgXcQ',
  title: 'Vídeo A',
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
};

const VIDEO_B: MediaSelection = {
  provider: 'direct',
  title: 'Vídeo B',
  url: 'https://cdn.exemplo.com/filme.mp4',
};

const VIDEO_C: MediaSelection = {
  provider: 'vimeo',
  providerId: '123456789',
  title: 'Vídeo C',
  url: 'https://vimeo.com/123456789',
};

function makeItem(id: string, media: MediaSelection, addedById = 'user-aaaa'): QueueItem {
  return { id, media, addedById, addedByName: 'Ana', addedAt: 1_700_000_000_000 };
}

function withItems(...items: QueueItem[]): WatchQueueState {
  return { ...emptyQueueState('user-aaaa'), items };
}

describe('mediaKey', () => {
  it('identifica vídeos por provedor e URL', () => {
    expect(mediaKey(VIDEO_A)).toContain('youtube');
    expect(mediaKey(VIDEO_A)).toContain(VIDEO_A.url);
    expect(mediaKey(VIDEO_A)).not.toBe(mediaKey(VIDEO_B));
    expect(mediaKey(null)).toBe('');
  });
});

describe('fila de vídeos', () => {
  it('adiciona itens ao final e incrementa a versão', () => {
    const base = emptyQueueState('user-aaaa');
    const item = makeItem('item-0001', VIDEO_A);
    const next = appendQueueItem(base, item);
    expect(next).not.toBeNull();
    expect(next?.version).toBe(1);
    expect(next?.updatedBy).toBe('user-aaaa');
    expect(next?.items).toEqual([item]);
    expect(base.items).toHaveLength(0);
  });

  it('não duplica item com o mesmo id', () => {
    const item = makeItem('item-0001', VIDEO_A);
    const state = { ...withItems(item), version: 1 };
    expect(appendQueueItem(state, item)).toBe(state);
  });

  it('respeita o limite máximo da fila', () => {
    const items = Array.from({ length: MAX_QUEUE_ITEMS }, (_, index) =>
      makeItem(`item-${String(index).padStart(4, '0')}`, VIDEO_A),
    );
    const state = withItems(...items);
    expect(appendQueueItem(state, makeItem('item-extra', VIDEO_B))).toBeNull();
  });

  it('remove itens pelo id', () => {
    const a = makeItem('item-0001', VIDEO_A);
    const b = makeItem('item-0002', VIDEO_B);
    const state = { ...withItems(a, b), version: 4 };
    const next = removeQueueItem(state, a.id, 'user-bbbb');
    expect(next.items).toEqual([b]);
    expect(next.version).toBe(5);
    expect(next.updatedBy).toBe('user-bbbb');
    // Remover id inexistente não muda o estado.
    expect(removeQueueItem(next, 'nao-existe', 'user-bbbb')).toBe(next);
  });

  it('detecta vídeo já presente na fila pela chave de mídia', () => {
    const state = withItems(makeItem('item-0001', VIDEO_A));
    expect(queueContainsMedia(state, mediaKey(VIDEO_A))).toBe(true);
    expect(queueContainsMedia(state, mediaKey(VIDEO_B))).toBe(false);
    expect(queueContainsMedia(state, '')).toBe(false);
  });
});

describe('votação para pular', () => {
  const keyA = mediaKey(VIDEO_A);

  it('adiciona e remove o voto do participante', () => {
    const base = withItems(makeItem('item-0001', VIDEO_B));
    const voted = toggleSkipVote(base, keyA, 'user-aaaa');
    expect(voted.votes).toEqual(['user-aaaa']);
    expect(voted.votesFor).toBe(keyA);
    expect(voted.version).toBe(base.version + 1);

    const second = toggleSkipVote(voted, keyA, 'user-bbbb');
    expect(second.votes).toEqual(['user-aaaa', 'user-bbbb']);

    const cancelled = toggleSkipVote(second, keyA, 'user-aaaa');
    expect(cancelled.votes).toEqual(['user-bbbb']);
  });

  it('ignora votos antigos quando o vídeo atual mudou', () => {
    const state = {
      ...withItems(makeItem('item-0001', VIDEO_B)),
      votes: ['user-bbbb'],
      votesFor: keyA,
    };
    const next = toggleSkipVote(state, mediaKey(VIDEO_B), 'user-aaaa');
    expect(next.votes).toEqual(['user-aaaa']);
    expect(next.votesFor).toBe(mediaKey(VIDEO_B));
  });

  it('só aprova quando todos os presentes votaram e há próximo vídeo', () => {
    const key = mediaKey(VIDEO_A);
    const queued = withItems(makeItem('item-0001', VIDEO_B));
    const oneVote: WatchQueueState = { ...queued, votes: ['user-aaaa'], votesFor: key };

    expect(hasPassedSkipVote(oneVote, key, ['user-aaaa', 'user-bbbb'])).toBe(false);
    expect(hasPassedSkipVote(oneVote, key, ['user-aaaa'])).toBe(true);
    expect(hasPassedSkipVote(oneVote, mediaKey(VIDEO_B), ['user-aaaa'])).toBe(false);

    const twoVotes: WatchQueueState = { ...queued, votes: ['user-aaaa', 'user-bbbb'], votesFor: key };
    expect(hasPassedSkipVote(twoVotes, key, ['user-aaaa', 'user-bbbb'])).toBe(true);

    // Sem próximo vídeo na fila, a votação não avança para lugar nenhum.
    expect(hasPassedSkipVote({ ...twoVotes, items: [] }, key, ['user-aaaa', 'user-bbbb'])).toBe(false);
  });
});

describe('avanço da fila', () => {
  it('pega o primeiro item, remove da fila e zera os votos', () => {
    const a = makeItem('item-0001', VIDEO_A);
    const b = makeItem('item-0002', VIDEO_B);
    const state: WatchQueueState = {
      ...withItems(a, b),
      version: 3,
      votes: ['user-aaaa', 'user-bbbb'],
      votesFor: mediaKey(VIDEO_C),
    };

    const { next, queue } = computeQueueAdvance(state, 'user-bbbb');
    expect(next).toEqual(VIDEO_A);
    expect(queue.items).toEqual([b]);
    expect(queue.votes).toEqual([]);
    expect(queue.votesFor).toBe('');
    expect(queue.version).toBe(4);
    expect(queue.updatedBy).toBe('user-bbbb');
  });

  it('devolve null quando a fila está vazia', () => {
    const { next, queue } = computeQueueAdvance(emptyQueueState(), 'user-aaaa');
    expect(next).toBeNull();
    expect(queue.items).toEqual([]);
  });
});

describe('mergeQueueState', () => {
  const base = emptyQueueState('user-aaaa');

  it('vence a versão maior', () => {
    const newer: WatchQueueState = { ...base, version: 2, items: [makeItem('item-0001', VIDEO_A)] };
    const older: WatchQueueState = { ...base, version: 1, items: [makeItem('item-0002', VIDEO_B)] };
    expect(mergeQueueState(older, newer)).toBe(newer);
    expect(mergeQueueState(newer, older)).toBe(newer);
  });

  it('desempata pelo updatedBy quando as versões são iguais', () => {
    const fromA: WatchQueueState = { ...base, version: 1, updatedBy: 'user-aaaa', votes: ['user-aaaa'], votesFor: 'x' };
    const fromB: WatchQueueState = { ...base, version: 1, updatedBy: 'user-bbbb', votes: ['user-bbbb'], votesFor: 'x' };
    expect(mergeQueueState(fromA, fromB)).toBe(fromB);
    expect(mergeQueueState(fromB, fromA)).toBe(fromB);
    expect(mergeQueueState(fromB, fromB)).toBe(fromB);
  });
});
