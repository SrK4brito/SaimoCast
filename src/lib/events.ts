import type {
  MediaSelection,
  Mode,
  LinkSelection,
  QueueItem,
  WatchHistoryItem,
  WatchQueueState,
} from '../types';
import { validateLinkSelection, validateMediaSelection } from './media';
import type { SyncPayload } from './sync';
import { MAX_MEDIA_KEY_LENGTH, mediaKey } from './queue';

export type SyncAction = SyncPayload['action'];

export interface SignalBase {
  target: string;
  sessionId: string;
}

export type SignalPayload =
  | (SignalBase & { type: 'offer'; sdp: string })
  | (SignalBase & { type: 'answer'; sdp: string })
  | (SignalBase & { type: 'ice'; candidate: RTCIceCandidateInit | null })
  | (SignalBase & { type: 'bye' })
  | (SignalBase & { type: 'restart-request' });

export interface MediaStatePayload {
  sharing: boolean;
  hasDisplayAudio?: boolean;
  reason?: string;
}

/** Estado do microfone de quem envia, para a barra de voz do outro participante. */
export interface VoiceStatePayload {
  active: boolean;
  muted: boolean;
}

export interface RoomStatePayload {
  mode: Mode;
  media: MediaSelection | null;
  link: LinkSelection | null;
  queue?: WatchQueueState;
}

/** Transição atômica da fila: quem sai, o que entra e a fila já sem o próximo. */
export interface QueueAdvancePayload {
  /** Chave do vídeo que estava tocando quando o avanço foi pedido. */
  fromKey: string;
  /** Próximo vídeo (ou null se a fila ficou vazia). */
  next: MediaSelection | null;
  /** Novo estado da fila, já com o próximo removido e votos zerados. */
  queue: WatchQueueState;
}

export interface RoomEventPayloads {
  sync: SyncPayload;
  'sync-request': { requestId: string };
  signal: SignalPayload;
  'voice-signal': SignalPayload;
  'voice-state': VoiceStatePayload;
  'media-state': MediaStatePayload;
  'queue-state': WatchQueueState;
  'queue-advance': QueueAdvancePayload;
  'history-item': WatchHistoryItem;
  mode: { mode: Mode };
  media: MediaSelection;
  link: LinkSelection;
  'room-state': RoomStatePayload;
  'state-request': { requestId: string };
  chat: { text: string; authorName: string };
  'room-closed': Record<string, never>;
  'clock-ping': { id: string; t0: number };
  'clock-pong': { id: string; t0: number; t1: number };
}

export type RoomEventKind = keyof RoomEventPayloads;

export const ROOM_EVENT_KINDS: RoomEventKind[] = [
  'sync',
  'sync-request',
  'signal',
  'voice-signal',
  'voice-state',
  'media-state',
  'queue-state',
  'queue-advance',
  'history-item',
  'mode',
  'media',
  'link',
  'room-state',
  'state-request',
  'chat',
  'room-closed',
  'clock-ping',
  'clock-pong',
];

export const ORDERED_EVENT_KINDS: ReadonlySet<RoomEventKind> = new Set<RoomEventKind>([
  'sync',
  'media-state',
  'queue-state',
  'queue-advance',
  'history-item',
  'mode',
  'media',
  'link',
  'room-state',
]);

export type RoomEvent = {
  [K in RoomEventKind]: {
    v: 1;
    id: string;
    roomId: string;
    senderId: string;
    senderSession: string;
    seq: number;
    sentAt: number;
    kind: K;
    payload: RoomEventPayloads[K];
  };
}[RoomEventKind];

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isId(value: unknown, max = 80): value is string {
  return typeof value === 'string' && value.length >= 4 && value.length <= max && /^[A-Za-z0-9_:.-]+$/.test(value);
}

function isMode(value: unknown): value is Mode {
  return value === 'watch' || value === 'screen' || value === 'link';
}

const SYNC_ACTIONS: ReadonlySet<string> = new Set(['play', 'pause', 'seek', 'state', 'tick']);

function validateSyncPayload(value: unknown): SyncPayload | null {
  if (!isRecord(value)) return null;
  if (typeof value.action !== 'string' || !SYNC_ACTIONS.has(value.action)) return null;
  if (!isFiniteNumber(value.position) || value.position < 0 || value.position > 7 * 24 * 3600) return null;
  if (!isFiniteNumber(value.referenceTime) || value.referenceTime <= 0) return null;
  if (typeof value.playing !== 'boolean') return null;
  return {
    action: value.action as SyncAction,
    position: value.position,
    referenceTime: value.referenceTime,
    playing: value.playing,
  };
}

function validateCandidate(value: unknown): RTCIceCandidateInit | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  if (typeof value.candidate !== 'string' || value.candidate.length > 4096) return undefined;
  const result: RTCIceCandidateInit = { candidate: value.candidate };
  if (value.sdpMid !== undefined && value.sdpMid !== null) {
    if (typeof value.sdpMid !== 'string' || value.sdpMid.length > 64) return undefined;
    result.sdpMid = value.sdpMid;
  }
  if (value.sdpMLineIndex !== undefined && value.sdpMLineIndex !== null) {
    if (typeof value.sdpMLineIndex !== 'number' || !Number.isInteger(value.sdpMLineIndex) || value.sdpMLineIndex < 0) {
      return undefined;
    }
    result.sdpMLineIndex = value.sdpMLineIndex;
  }
  if (value.usernameFragment !== undefined && value.usernameFragment !== null) {
    if (typeof value.usernameFragment !== 'string' || value.usernameFragment.length > 256) return undefined;
    result.usernameFragment = value.usernameFragment;
  }
  return result;
}

function validateSignalPayload(value: unknown): SignalPayload | null {
  if (!isRecord(value)) return null;
  if (!isId(value.target)) return null;
  if (typeof value.sessionId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(value.sessionId)) return null;
  const base = { target: value.target, sessionId: value.sessionId };

  switch (value.type) {
    case 'offer':
    case 'answer': {
      if (typeof value.sdp !== 'string' || value.sdp.length < 10 || value.sdp.length > 60_000) return null;
      return { ...base, type: value.type, sdp: value.sdp };
    }
    case 'ice': {
      const candidate = validateCandidate(value.candidate);
      if (candidate === undefined) return null;
      return { ...base, type: 'ice', candidate };
    }
    case 'bye':
      return { ...base, type: 'bye' };
    case 'restart-request':
      return { ...base, type: 'restart-request' };
    default:
      return null;
  }
}

function validateMediaStatePayload(value: unknown): MediaStatePayload | null {
  if (!isRecord(value) || typeof value.sharing !== 'boolean') return null;
  const result: MediaStatePayload = { sharing: value.sharing };
  if (typeof value.hasDisplayAudio === 'boolean') result.hasDisplayAudio = value.hasDisplayAudio;
  if (typeof value.reason === 'string' && value.reason.length <= 40) result.reason = value.reason;
  return result;
}

function validateVoiceStatePayload(value: unknown): VoiceStatePayload | null {
  if (!isRecord(value) || typeof value.active !== 'boolean' || typeof value.muted !== 'boolean') return null;
  return { active: value.active, muted: value.muted };
}

function validateQueueItem(value: unknown): QueueItem | null {
  if (!isRecord(value)) return null;
  if (!isId(value.id)) return null;
  const media = validateMediaSelection(value.media);
  if (!media) return null;
  if (!isId(value.addedById)) return null;
  if (typeof value.addedByName !== 'string') return null;
  const addedByName = value.addedByName.replace(/\s+/g, ' ').trim();
  if (!addedByName || addedByName.length > 32) return null;
  if (!isFiniteNumber(value.addedAt) || value.addedAt <= 0) return null;
  return { id: value.id, media, addedById: value.addedById, addedByName, addedAt: value.addedAt };
}

const MAX_QUEUE_ITEMS = 50;

function validateQueueState(value: unknown): WatchQueueState | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.version !== 'number' ||
    !Number.isInteger(value.version) ||
    value.version < 0 ||
    value.version > 1_000_000
  ) {
    return null;
  }
  if (!isId(value.updatedBy)) return null;
  if (!Array.isArray(value.items) || value.items.length > MAX_QUEUE_ITEMS) return null;
  const items: QueueItem[] = [];
  const itemIds = new Set<string>();
  for (const raw of value.items) {
    const item = validateQueueItem(raw);
    if (!item || itemIds.has(item.id)) return null;
    itemIds.add(item.id);
    items.push(item);
  }
  if (!Array.isArray(value.votes) || value.votes.length > 4) return null;
  const votes: string[] = [];
  for (const raw of value.votes) {
    if (!isId(raw) || votes.includes(raw)) return null;
    votes.push(raw);
  }
  if (typeof value.votesFor !== 'string' || value.votesFor.length > MAX_MEDIA_KEY_LENGTH) return null;
  return {
    version: value.version,
    updatedBy: value.updatedBy,
    items,
    votes,
    votesFor: value.votesFor,
  };
}

function validateHistoryItem(value: unknown): WatchHistoryItem | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.mediaKey !== 'string' ||
    value.mediaKey.length === 0 ||
    value.mediaKey.length > MAX_MEDIA_KEY_LENGTH
  ) {
    return null;
  }
  const media = validateMediaSelection(value.media);
  if (!media || mediaKey(media) !== value.mediaKey) return null;
  if (!isFiniteNumber(value.watchedAt) || value.watchedAt <= 0) return null;
  if (typeof value.watchedByName !== 'string') return null;
  const watchedByName = value.watchedByName.replace(/\s+/g, ' ').trim();
  if (!watchedByName || watchedByName.length > 32) return null;
  return { mediaKey: value.mediaKey, media, watchedAt: value.watchedAt, watchedByName };
}

function validateQueueAdvancePayload(value: unknown): QueueAdvancePayload | null {
  if (!isRecord(value)) return null;
  if (typeof value.fromKey !== 'string' || value.fromKey.length > MAX_MEDIA_KEY_LENGTH) return null;
  let next: MediaSelection | null = null;
  if (value.next !== null && value.next !== undefined) {
    next = validateMediaSelection(value.next);
    if (!next) return null;
  }
  const queue = validateQueueState(value.queue);
  if (!queue) return null;
  return { fromKey: value.fromKey, next, queue };
}

function validateRoomStatePayload(value: unknown): RoomStatePayload | null {
  if (!isRecord(value) || !isMode(value.mode)) return null;
  let media: MediaSelection | null = null;
  if (value.media !== null && value.media !== undefined) {
    media = validateMediaSelection(value.media);
    if (!media) return null;
  }
  let link: LinkSelection | null = null;
  if (value.link !== null && value.link !== undefined) {
    link = validateLinkSelection(value.link);
    if (!link) return null;
  }
  let queue: WatchQueueState | undefined;
  if (value.queue !== null && value.queue !== undefined) {
    const parsedQueue = validateQueueState(value.queue);
    if (!parsedQueue) return null;
    queue = parsedQueue;
  }
  const result: RoomStatePayload = { mode: value.mode, media, link };
  if (queue) result.queue = queue;
  return result;
}

function validatePayload(kind: RoomEventKind, value: unknown): unknown | null {
  if (!isRecord(value)) return null;
  switch (kind) {
    case 'sync':
      return validateSyncPayload(value);
    case 'sync-request':
    case 'state-request':
      return isId(value.requestId) ? { requestId: value.requestId } : null;
    case 'signal':
    case 'voice-signal':
      return validateSignalPayload(value);
    case 'voice-state':
      return validateVoiceStatePayload(value);
    case 'media-state':
      return validateMediaStatePayload(value);
    case 'queue-state':
      return validateQueueState(value);
    case 'queue-advance':
      return validateQueueAdvancePayload(value);
    case 'history-item':
      return validateHistoryItem(value);
    case 'mode':
      return isMode(value.mode) ? { mode: value.mode } : null;
    case 'media':
      return validateMediaSelection(value);
    case 'link':
      return validateLinkSelection(value);
    case 'room-state':
      return validateRoomStatePayload(value);
    case 'chat': {
      if (typeof value.text !== 'string' || typeof value.authorName !== 'string') return null;
      const text = value.text.replace(/\s+/g, ' ').trim();
      const authorName = value.authorName.replace(/\s+/g, ' ').trim();
      if (!text || text.length > 500 || !authorName || authorName.length > 32) return null;
      return { text, authorName };
    }
    case 'room-closed':
      return {};
    case 'clock-ping':
      if (!isId(value.id) || !isFiniteNumber(value.t0) || value.t0 <= 0) return null;
      return { id: value.id, t0: value.t0 };
    case 'clock-pong':
      if (!isId(value.id) || !isFiniteNumber(value.t0) || !isFiniteNumber(value.t1)) return null;
      if (value.t0 <= 0 || value.t1 <= 0) return null;
      return { id: value.id, t0: value.t0, t1: value.t1 };
    default:
      return null;
  }
}

/** Valida o envelope e o payload de um evento vindo do canal Realtime. */
export function parseRoomEvent(raw: unknown): RoomEvent | null {
  if (!isRecord(raw)) return null;
  if (raw.v !== 1) return null;
  if (!isId(raw.id)) return null;
  if (!isId(raw.roomId)) return null;
  if (!isId(raw.senderId)) return null;
  if (!isId(raw.senderSession)) return null;
  if (typeof raw.seq !== 'number' || !Number.isInteger(raw.seq) || raw.seq < 1) return null;
  if (!isFiniteNumber(raw.sentAt) || raw.sentAt <= 0) return null;
  if (typeof raw.kind !== 'string' || !ROOM_EVENT_KINDS.includes(raw.kind as RoomEventKind)) return null;

  const kind = raw.kind as RoomEventKind;
  const payload = validatePayload(kind, raw.payload);
  if (payload === null) return null;

  return {
    v: 1,
    id: raw.id,
    roomId: raw.roomId,
    senderId: raw.senderId,
    senderSession: raw.senderSession,
    seq: raw.seq,
    sentAt: raw.sentAt,
    kind,
    payload,
  } as RoomEvent;
}

export type GateRejectReason = 'invalid' | 'wrong-room' | 'self' | 'duplicate' | 'stale-sequence';

export type GateResult = { accepted: true; event: RoomEvent } | { accepted: false; reason: GateRejectReason };

interface SenderState {
  session: string;
  lastOrderedSeq: number;
  seen: Set<string>;
  seenQueue: string[];
}

/**
 * Porteiro dos eventos recebidos:
 * - valida envelope/payload;
 * - descarta eventos da própria pessoa, de outra sala e duplicados;
 * - descarta eventos ordenados (sync, modo, mídia, link...) com sequência antiga;
 * - reinicia o controle de sequência quando o remetente abre uma nova sessão
 *   (por exemplo, depois de recarregar a página).
 */
export class EventGate {
  private senders = new Map<string, SenderState>();

  constructor(
    private readonly roomId: string,
    private readonly selfId: string,
    private readonly maxSeen = 800,
  ) {}

  accept(raw: unknown): GateResult {
    const event = parseRoomEvent(raw);
    if (!event) return { accepted: false, reason: 'invalid' };
    if (event.roomId !== this.roomId) return { accepted: false, reason: 'wrong-room' };
    if (event.senderId === this.selfId) return { accepted: false, reason: 'self' };

    let state = this.senders.get(event.senderId);
    if (!state || state.session !== event.senderSession) {
      state = {
        session: event.senderSession,
        lastOrderedSeq: 0,
        seen: new Set<string>(),
        seenQueue: [],
      };
      this.senders.set(event.senderId, state);
    }

    if (state.seen.has(event.id)) return { accepted: false, reason: 'duplicate' };
    state.seen.add(event.id);
    state.seenQueue.push(event.id);
    if (state.seenQueue.length > this.maxSeen) {
      const oldest = state.seenQueue.shift();
      if (oldest) state.seen.delete(oldest);
    }

    if (ORDERED_EVENT_KINDS.has(event.kind)) {
      if (event.seq <= state.lastOrderedSeq) return { accepted: false, reason: 'stale-sequence' };
      state.lastOrderedSeq = event.seq;
    }

    return { accepted: true, event };
  }

  reset(): void {
    this.senders.clear();
  }
}
