import type { WatchHistoryItem } from '../types';

export const MAX_HISTORY_ITEMS = 100;

/**
 * Insere ou atualiza um item do histórico pela chave de mídia. O mais recente
 * fica primeiro; um item com `watchedAt` mais antigo que o já registrado é
 * ignorado (útil quando eventos chegam fora de ordem).
 */
export function mergeHistoryItem(items: WatchHistoryItem[], incoming: WatchHistoryItem): WatchHistoryItem[] {
  const existing = items.find((item) => item.mediaKey === incoming.mediaKey);
  if (existing && existing.watchedAt > incoming.watchedAt) return items;
  if (
    existing &&
    existing.watchedAt === incoming.watchedAt &&
    existing.watchedByName === incoming.watchedByName &&
    existing.media.title === incoming.media.title &&
    existing.media.url === incoming.media.url
  ) {
    return items;
  }

  const next = [incoming, ...items.filter((item) => item.mediaKey !== incoming.mediaKey)];
  next.sort((a, b) => b.watchedAt - a.watchedAt);
  return next.length > MAX_HISTORY_ITEMS ? next.slice(0, MAX_HISTORY_ITEMS) : next;
}

export function mergeHistoryLists(current: WatchHistoryItem[], incoming: WatchHistoryItem[]): WatchHistoryItem[] {
  let next = current;
  for (const item of incoming) {
    next = mergeHistoryItem(next, item);
  }
  return next;
}
