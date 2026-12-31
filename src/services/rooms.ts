import type { SupabaseClient } from '@supabase/supabase-js';
import type { RoomAccess, RoomRole } from '../types';
import { messageForRoomError } from '../lib/errors';

export type RoomErrorCode =
  | 'ROOM_FULL'
  | 'ROOM_EXPIRED'
  | 'ROOM_CLOSED'
  | 'ROOM_NOT_FOUND'
  | 'INVALID_CODE'
  | 'NOT_AUTHENTICATED'
  | 'NOT_ROOM_OWNER'
  | 'NETWORK'
  | 'UNKNOWN';

export class RoomAccessError extends Error {
  readonly code: RoomErrorCode;
  constructor(code: RoomErrorCode, message?: string) {
    super(message ?? messageForRoomError(code));
    this.name = 'RoomAccessError';
    this.code = code;
  }
}

const KNOWN_CODES: RoomErrorCode[] = [
  'ROOM_FULL',
  'ROOM_EXPIRED',
  'ROOM_CLOSED',
  'ROOM_NOT_FOUND',
  'INVALID_CODE',
  'NOT_AUTHENTICATED',
  'NOT_ROOM_OWNER',
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function parseRoomAccess(data: unknown): RoomAccess {
  const raw = asRecord(Array.isArray(data) ? data[0] : data);
  if (!raw) throw new RoomAccessError('UNKNOWN');
  const role = raw.role === 'host' || raw.role === 'guest' ? (raw.role as RoomRole) : null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.inviteCode !== 'string' ||
    typeof raw.ownerId !== 'string' ||
    typeof raw.expiresAt !== 'string' ||
    typeof raw.joinedAt !== 'string' ||
    !role
  ) {
    throw new RoomAccessError('UNKNOWN');
  }
  return {
    id: raw.id,
    inviteCode: raw.inviteCode,
    ownerId: raw.ownerId,
    title: typeof raw.title === 'string' ? raw.title : null,
    role,
    expiresAt: raw.expiresAt,
    joinedAt: raw.joinedAt,
  };
}

function mapRpcError(error: { message?: string; code?: string; details?: string | null } | null): RoomAccessError {
  const message = `${error?.message ?? ''} ${error?.details ?? ''}`;
  for (const code of KNOWN_CODES) {
    if (message.includes(code)) return new RoomAccessError(code);
  }
  const lower = message.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('load failed') ||
    lower.includes('timeout') ||
    error?.code === ''
  ) {
    return new RoomAccessError('NETWORK');
  }
  if (error?.code === 'PGRST202' || lower.includes('could not find the function')) {
    return new RoomAccessError(
      'UNKNOWN',
      'As funções do SaimoCast não foram encontradas no Supabase. Aplique o arquivo supabase/schema.sql.',
    );
  }
  return new RoomAccessError('UNKNOWN');
}

export async function createRoom(supabase: SupabaseClient, title?: string): Promise<RoomAccess> {
  const { data, error } = await supabase.rpc('create_room', { p_title: title ?? null });
  if (error) throw mapRpcError(error);
  try {
    return parseRoomAccess(data);
  } catch {
    throw new RoomAccessError('UNKNOWN');
  }
}

export async function joinRoom(supabase: SupabaseClient, code: string): Promise<RoomAccess> {
  const { data, error } = await supabase.rpc('join_room', { p_code: code });
  if (error) throw mapRpcError(error);
  try {
    return parseRoomAccess(data);
  } catch {
    throw new RoomAccessError('UNKNOWN');
  }
}

export async function leaveRoom(supabase: SupabaseClient, roomId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_room', { p_room_id: roomId });
  if (error) throw mapRpcError(error);
}

export async function closeRoom(supabase: SupabaseClient, roomId: string): Promise<void> {
  const { error } = await supabase.rpc('close_room', { p_room_id: roomId });
  if (error) throw mapRpcError(error);
}
