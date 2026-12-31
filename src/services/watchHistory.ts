import type { SupabaseClient } from '@supabase/supabase-js';
import type { MediaSelection, WatchHistoryItem } from '../types';
import { validateMediaSelection } from '../lib/media';
import { MAX_MEDIA_KEY_LENGTH, mediaKey } from '../lib/queue';

function parseHistoryTimestamp(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function parseHistoryItem(value: unknown): WatchHistoryItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.mediaKey !== 'string' || !raw.mediaKey || raw.mediaKey.length > MAX_MEDIA_KEY_LENGTH) return null;
  const media = validateMediaSelection(raw.media);
  if (!media || mediaKey(media) !== raw.mediaKey) return null;
  const watchedAt = parseHistoryTimestamp(raw.watchedAt);
  if (watchedAt === null) return null;
  if (typeof raw.watchedByName !== 'string') return null;
  const watchedByName = raw.watchedByName.replace(/\s+/g, ' ').trim().slice(0, 32);
  if (!watchedByName) return null;
  return { mediaKey: raw.mediaKey, media, watchedAt, watchedByName };
}

export async function listWatchHistory(
  supabase: SupabaseClient,
  roomId: string,
): Promise<WatchHistoryItem[]> {
  const { data, error } = await supabase.rpc('list_room_watch_history', { p_room_id: roomId });
  if (error) throw error;
  if (!Array.isArray(data)) return [];
  const items: WatchHistoryItem[] = [];
  for (const raw of data) {
    const item = parseHistoryItem(raw);
    if (item) items.push(item);
  }
  return items;
}

export async function recordWatchHistory(
  supabase: SupabaseClient,
  roomId: string,
  media: MediaSelection,
  watchedByName: string,
): Promise<WatchHistoryItem | null> {
  const { data, error } = await supabase.rpc('record_room_watch_history', {
    p_room_id: roomId,
    p_media: {
      provider: media.provider,
      providerId: media.providerId ?? null,
      providerHash: media.providerHash ?? null,
      title: media.title,
      url: media.url,
      sharedByName: media.sharedByName ?? null,
    },
    p_watched_by_name: watchedByName,
  });
  if (error) throw error;
  return parseHistoryItem(data);
}
