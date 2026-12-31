import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { PresencePayload, RoomRole } from '../types';
import {
  parseRoomEvent,
  type RoomEvent,
  type RoomEventKind,
  type RoomEventPayloads,
} from '../lib/events';

export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface RoomChannelCallbacks {
  onStatus: (status: RealtimeStatus, detail?: string) => void;
  onEvent: (event: RoomEvent) => void;
  onPresence: (users: PresencePayload[]) => void;
}

const CHANNEL_EVENT = 'room-event';

function parsePresencePayload(value: unknown, key: string): PresencePayload | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const role: RoomRole | null = v.role === 'host' || v.role === 'guest' ? v.role : null;
  if (
    typeof v.userId !== 'string' ||
    v.userId !== key ||
    typeof v.name !== 'string' ||
    typeof v.sessionId !== 'string' ||
    typeof v.joinedAt !== 'number' ||
    typeof v.onlineAt !== 'number' ||
    !role
  ) {
    return null;
  }
  return {
    userId: v.userId,
    name: v.name.slice(0, 24) || 'Convidado',
    role,
    joinedAt: v.joinedAt,
    sessionId: v.sessionId,
    onlineAt: v.onlineAt,
  };
}

function errorDetail(error: unknown): string | undefined {
  if (!error) return undefined;
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message;
  }
  return undefined;
}

/**
 * Canal Realtime privado de uma sala. Responsável por presença, reconexão e
 * envio/recebimento de eventos pequenos (sinalização, sync, chat). Mídia nunca
 * passa por aqui.
 */
export class RoomChannel {
  private channel: RealtimeChannel | null = null;
  private disposed = true;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempts = 0;
  private seq = 0;
  private readonly senderSession = crypto.randomUUID();
  private currentStatus: RealtimeStatus = 'disconnected';
  private readonly onlineHandler = () => this.handleOnline();
  private readonly offlineHandler = () => this.handleOffline();

  constructor(
    private readonly client: SupabaseClient,
    private readonly roomId: string,
    private readonly selfId: string,
    private readonly presence: Omit<PresencePayload, 'onlineAt'>,
    private readonly callbacks: RoomChannelCallbacks,
  ) {}

  start(): void {
    if (!this.disposed) return;
    this.disposed = false;
    this.retryAttempts = 0;
    window.addEventListener('online', this.onlineHandler);
    window.addEventListener('offline', this.offlineHandler);
    this.emitStatus('connecting');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.emitStatus('reconnecting', 'offline');
      this.scheduleReconnect();
      return;
    }
    this.openChannel();
  }

  dispose(notify = false): void {
    if (this.disposed) {
      if (notify) this.emitStatus('disconnected');
      return;
    }
    this.disposed = true;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    window.removeEventListener('online', this.onlineHandler);
    window.removeEventListener('offline', this.offlineHandler);
    const channel = this.detachChannel();
    if (channel && notify) this.emitStatus('disconnected');
  }

  reconnectNow(): void {
    if (this.disposed) return;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.retryAttempts = 0;
    this.detachChannel();
    this.emitStatus('reconnecting');
    this.openChannel();
  }

  get status(): RealtimeStatus {
    return this.currentStatus;
  }

  async send<K extends RoomEventKind>(kind: K, payload: RoomEventPayloads[K]): Promise<boolean> {
    const channel = this.channel;
    if (!channel || this.currentStatus !== 'connected') return false;
    this.seq += 1;
    const event = {
      v: 1,
      id: crypto.randomUUID(),
      roomId: this.roomId,
      senderId: this.selfId,
      senderSession: this.senderSession,
      seq: this.seq,
      sentAt: Date.now(),
      kind,
      payload,
    };
    try {
      const result = await channel.send({ type: 'broadcast', event: CHANNEL_EVENT, payload: event });
      return result === 'ok';
    } catch {
      return false;
    }
  }

  private detachChannel(): RealtimeChannel | null {
    const channel = this.channel;
    this.channel = null;
    if (!channel) return null;
    try {
      void channel.untrack();
    } catch {
      // ignora: o canal será removido de qualquer forma
    }
    void this.client.removeChannel(channel).catch(() => false);
    return channel;
  }

  private openChannel(): void {
    if (this.disposed) return;
    const channel = this.client.channel(this.roomId, {
      config: {
        private: true,
        broadcast: { self: false, ack: true },
        presence: { key: this.selfId, enabled: true },
      },
    });
    this.channel = channel;

    channel
      .on('broadcast', { event: CHANNEL_EVENT }, (message) => {
        if (this.channel !== channel || this.disposed) return;
        const event = parseRoomEvent((message as { payload?: unknown }).payload);
        if (event) this.callbacks.onEvent(event);
      })
      .on('presence', { event: 'sync' }, () => {
        if (this.channel !== channel || this.disposed) return;
        this.emitPresence();
      });

    channel.subscribe((status, error) => {
      if (this.channel !== channel || this.disposed) return;

      if (status === 'SUBSCRIBED') {
        this.retryAttempts = 0;
        this.emitStatus('connected');
        void channel
          .track({ ...this.presence, onlineAt: Date.now() })
          .then(() => {
            if (this.channel === channel && !this.disposed) this.emitPresence();
          })
          .catch(() => {
            if (this.channel === channel && !this.disposed) this.scheduleReconnect();
          });
        return;
      }

      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        const detail = errorDetail(error);
        const nextStatus: RealtimeStatus = this.retryAttempts >= 2 ? 'disconnected' : 'reconnecting';
        this.emitStatus(nextStatus, detail);
        this.scheduleReconnect();
        return;
      }

      if (status === 'CLOSED' && !this.disposed) {
        this.emitStatus('reconnecting');
        this.scheduleReconnect();
      }
    });
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.retryTimer !== null) return;
    this.retryAttempts += 1;
    const delay = Math.min(1000 * 2 ** Math.min(this.retryAttempts - 1, 4), 10_000) + Math.random() * 350;
    this.detachChannel();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.disposed) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.emitStatus('reconnecting', 'offline');
        this.scheduleReconnect();
        return;
      }
      this.openChannel();
    }, delay);
  }

  private handleOnline(): void {
    if (this.disposed) return;
    this.reconnectNow();
  }

  private handleOffline(): void {
    if (this.disposed) return;
    this.emitStatus('reconnecting', 'offline');
    this.scheduleReconnect();
  }

  private emitStatus(status: RealtimeStatus, detail?: string): void {
    this.currentStatus = status;
    this.callbacks.onStatus(status, detail);
  }

  private emitPresence(): void {
    const channel = this.channel;
    if (!channel) return;
    const state = channel.presenceState<PresencePayload>();
    const byUser = new Map<string, PresencePayload>();
    for (const [key, metas] of Object.entries(state)) {
      for (const meta of metas) {
        const parsed = parsePresencePayload((meta as { payload?: unknown }).payload ?? meta, key);
        if (!parsed) continue;
        const existing = byUser.get(parsed.userId);
        if (!existing || parsed.onlineAt >= existing.onlineAt) byUser.set(parsed.userId, parsed);
      }
    }
    this.callbacks.onPresence([...byUser.values()].sort((a, b) => a.joinedAt - b.joinedAt));
  }
}
