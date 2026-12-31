import { describe, expect, it } from 'vitest';
import type { MediaSelection, WatchHistoryItem } from '../types';
import { MAX_HISTORY_ITEMS, mergeHistoryItem, mergeHistoryLists } from './history';

const MEDIA_A: MediaSelection = {
  provider: 'youtube',
  providerId: 'dQw4w9WgXcQ',
  title: 'Vídeo A',
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
};

const MEDIA_B: MediaSelection = {
  provider: 'direct',
  title: 'Vídeo B',
  url: 'https://cdn.exemplo.com/filme.mp4',
};

function item(media: MediaSelection, watchedAt: number, watchedByName = 'Ana'): WatchHistoryItem {
  return {
    mediaKey: `${media.provider}|${media.providerId ?? ''}|${media.providerHash ?? ''}|${media.url}`,
    media,
    watchedAt,
    watchedByName,
  };
}

describe('histórico de vídeos sincronizados', () => {
  it('adiciona um item novo no topo', () => {
    const a = item(MEDIA_A, 2000);
    const b = item(MEDIA_B, 1000);
    expect(mergeHistoryItem([b], a)).toEqual([a, b]);
  });

  it('não duplica o mesmo vídeo e mantém o mais recente', () => {
    const older = item(MEDIA_A, 1000, 'Ana');
    const newer = item(MEDIA_A, 3000, 'Bia');
    const afterOlder = mergeHistoryItem([newer], older);
    expect(afterOlder).toEqual([newer]);

    const afterNewer = mergeHistoryItem([older], newer);
    expect(afterNewer).toEqual([newer]);
  });

  it('ignora evento idêntico e não altera a referência', () => {
    const a = item(MEDIA_A, 2000);
    const list = [a];
    expect(mergeHistoryItem(list, { ...a })).toBe(list);
  });

  it('mescla listas e ordena do mais recente para o mais antigo', () => {
    const a = item(MEDIA_A, 1000);
    const b = item(MEDIA_B, 3000);
    expect(mergeHistoryLists([a], [b])).toEqual([b, a]);
  });

  it('limita o histórico ao máximo de itens', () => {
    let list: WatchHistoryItem[] = [];
    for (let index = 0; index < MAX_HISTORY_ITEMS + 5; index += 1) {
      const media: MediaSelection = { ...MEDIA_B, url: `https://cdn.exemplo.com/filme-${index}.mp4` };
      list = mergeHistoryItem(list, item(media, 1000 + index));
    }
    expect(list).toHaveLength(MAX_HISTORY_ITEMS);
    expect(list[0].media.url).toContain(`filme-${MAX_HISTORY_ITEMS + 4}.mp4`);
    expect(list[list.length - 1].media.url).toContain('filme-5.mp4');
  });
});
