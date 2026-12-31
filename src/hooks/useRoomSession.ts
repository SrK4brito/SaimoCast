import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ChatMessage,
  ConnectionStatus,
  LinkSelection,
  MediaSelection,
  Mode,
  PresencePayload,
  QueueItem,
  RoomAccess,
  WatchHistoryItem,
  WatchQueueState,
} from '../types';
import { EventGate } from '../lib/events';
import type {
  RoomEvent,
  RoomStatePayload,
  SignalPayload,
  MediaStatePayload,
  RoomEventPayloads,
  RoomEventKind,
  QueueAdvancePayload,
} from '../lib/events';
import type { SyncPayload } from '../lib/sync';
import { chooseBestClockOffset, computeClockOffset } from '../lib/sync';
import { MediaValidationError, isEmbeddableProvider, selectionFromInput } from '../lib/media';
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
} from '../lib/queue';
import { mergeHistoryLists } from '../lib/history';
import { getSupabase } from '../lib/supabase';
import { RoomChannel, type RealtimeStatus } from '../services/RoomChannel';
import { listWatchHistory, recordWatchHistory } from '../services/watchHistory';
import { usePeerMedia } from './usePeerMedia';
import { useVoiceChat } from './useVoiceChat';

export interface IncomingSync {
  key: string;
  senderId: string;
  payload: SyncPayload;
}

export interface IncomingSyncRequest {
  key: string;
  requestId: string;
}

export type ShareLinkResult =
  | { ok: true; link: LinkSelection; media: MediaSelection | null }
  | { ok: false; error: string };

export type QueueAddResult =
  | { ok: true; item: QueueItem }
  | { ok: false; error: string };

interface UseRoomSessionOptions {
  access: RoomAccess;
  userId: string;
  displayName: string;
  onRoomClosed: () => void;
}

interface PendingPing {
  senderId: string;
  t0: number;
}

function otherParticipant(users: PresencePayload[], selfId: string): PresencePayload | null {
  return users.find((user) => user.userId !== selfId) ?? null;
}

function isSeniorTo(other: PresencePayload | null, selfId: string, joinedAt: number): boolean {
  if (!other) return true;
  if (joinedAt !== other.joinedAt) return joinedAt < other.joinedAt;
  return selfId < other.userId;
}

export function useRoomSession({ access, userId, displayName, onRoomClosed }: UseRoomSessionOptions) {
  const supabase = useMemo(() => getSupabase(), []);
  const joinedAtRef = useRef(Date.now());
  const senderSessionRef = useRef(crypto.randomUUID());

  const [mode, setModeState] = useState<Mode>('watch');
  const [media, setMediaState] = useState<MediaSelection | null>(null);
  const [link, setLinkState] = useState<LinkSelection | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [presenceUsers, setPresenceUsers] = useState<PresencePayload[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');
  const [channelIssue, setChannelIssue] = useState<string | null>(null);
  const [partnerLost, setPartnerLost] = useState(false);
  const [lastPartnerName, setLastPartnerName] = useState<string | null>(null);
  const [incomingSync, setIncomingSync] = useState<IncomingSync | null>(null);
  const [syncRequest, setSyncRequest] = useState<IncomingSyncRequest | null>(null);
  const [remoteVoice, setRemoteVoice] = useState<{ active: boolean; muted: boolean }>({ active: false, muted: false });
  const [queueState, setQueueState] = useState<WatchQueueState>(() => emptyQueueState(userId));
  const [history, setHistory] = useState<WatchHistoryItem[]>([]);

  const modeRef = useRef<Mode>('watch');
  const mediaRef = useRef<MediaSelection | null>(null);
  const linkRef = useRef<LinkSelection | null>(null);
  const queueRef = useRef<WatchQueueState>(queueState);
  const historyRef = useRef<WatchHistoryItem[]>([]);
  const lastRecordedHistoryKeyRef = useRef<string | null>(null);
  const autoPlayRef = useRef<{ key: string } | null>(null);
  const lastAutoAdvanceKeyRef = useRef<string | null>(null);
  const presenceRef = useRef<PresencePayload[]>([]);
  const realtimeStatusRef = useRef<RealtimeStatus>('connecting');
  const channelRef = useRef<RoomChannel | null>(null);
  const gateRef = useRef<EventGate | null>(null);
  const stateReceivedForRef = useRef<string | null>(null);
  const hadPartnerRef = useRef(false);
  const roomClosedRef = useRef(false);
  const onRoomClosedRef = useRef(onRoomClosed);
  onRoomClosedRef.current = onRoomClosed;

  const clockSamplesRef = useRef<Map<string, Array<{ offsetMs: number; rttMs: number }>>>(new Map());
  const clockOffsetRef = useRef<Map<string, number>>(new Map());
  const pendingPingsRef = useRef<Map<string, PendingPing>>(new Map());

  const sendEventRef = useRef(
    <K extends RoomEventKind>(_kind: K, _payload: RoomEventPayloads[K]): Promise<boolean> => Promise.resolve(false),
  );
  const peerRef = useRef<ReturnType<typeof usePeerMedia> | null>(null);

  const sendEvent = <K extends RoomEventKind>(kind: K, payload: RoomEventPayloads[K]): Promise<boolean> => {
    const channel = channelRef.current;
    if (!channel) return Promise.resolve(false);
    return channel.send(kind, payload);
  };
  sendEventRef.current = sendEvent;

  const sendSignal = (signal: SignalPayload) => {
    void sendEventRef.current('signal', signal);
  };
  const sendMediaState = (payload: MediaStatePayload) => {
    void sendEventRef.current('media-state', payload);
  };
  const sendVoiceSignal = (signal: SignalPayload) => {
    void sendEventRef.current('voice-signal', signal);
  };
  const sendVoiceState = (payload: { active: boolean; muted: boolean }) => {
    void sendEventRef.current('voice-state', payload);
  };

  const otherUser = otherParticipant(presenceUsers, userId);
  const peer = usePeerMedia({
    selfId: userId,
    otherUserId: otherUser?.userId ?? null,
    sendSignal,
    sendMediaState,
  });
  peerRef.current = peer;

  const voice = useVoiceChat({
    selfId: userId,
    otherUserId: otherUser?.userId ?? null,
    sendVoiceSignal,
    sendVoiceState,
  });

  function applyModeLocal(next: Mode) {
    const previous = modeRef.current;
    if (previous === next) return;
    modeRef.current = next;
    setModeState(next);
    setIncomingSync(null);
    setSyncRequest(null);
    if (next !== 'screen' && previous === 'screen') {
      peerRef.current?.stopScreenShare();
    }
  }

  function applyMediaLocal(next: MediaSelection | null) {
    const previousKey = mediaKey(mediaRef.current);
    const nextKey = mediaKey(next);
    mediaRef.current = next;
    setMediaState(next);
    setIncomingSync(null);
    if (previousKey !== nextKey) {
      autoPlayRef.current = null;
      lastAutoAdvanceKeyRef.current = null;
      lastRecordedHistoryKeyRef.current = null;
    }
  }

  function applyLinkLocal(next: LinkSelection | null) {
    linkRef.current = next;
    setLinkState(next);
  }

  function setQueueLocal(next: WatchQueueState) {
    queueRef.current = next;
    setQueueState(next);
  }

  function applyLocalQueue(next: WatchQueueState, broadcast: boolean) {
    if (next === queueRef.current) return;
    setQueueLocal(next);
    if (broadcast) void sendEventRef.current('queue-state', next);
  }

  function applyRemoteQueueState(incoming: WatchQueueState) {
    const merged = mergeQueueState(queueRef.current, incoming);
    if (merged === queueRef.current) return;
    setQueueLocal(merged);
  }

  function applyHistoryItems(items: WatchHistoryItem[]) {
    if (items.length === 0) return;
    const next = mergeHistoryLists(historyRef.current, items);
    if (next === historyRef.current) return;
    historyRef.current = next;
    setHistory(next);
  }

  function clearHistoryLocal() {
    if (historyRef.current.length === 0) return;
    historyRef.current = [];
    setHistory([]);
  }

  /**
   * Avança para o próximo vídeo da fila (por votação, fim do vídeo ou skip do
   * anfitrião). O evento carrega `fromKey` para que avanços duplicados
   * simultâneos sejam idempotentes dos dois lados.
   */
  function advanceQueue(actorId: string) {
    if (queueRef.current.items.length === 0) return;
    const fromKey = mediaKey(mediaRef.current);
    const { next, queue } = computeQueueAdvance(queueRef.current, actorId);
    setQueueLocal(queue);
    applyMediaLocal(next);
    if (next) autoPlayRef.current = { key: mediaKey(next) };
    void sendEventRef.current('queue-advance', { fromKey, next, queue });
  }

  function applyRemoteAdvance(payload: QueueAdvancePayload) {
    const merged = mergeQueueState(queueRef.current, payload.queue);
    if (merged !== queueRef.current) setQueueLocal(merged);
    if (mediaKey(mediaRef.current) === payload.fromKey) {
      applyMediaLocal(payload.next);
      if (payload.next) autoPlayRef.current = { key: mediaKey(payload.next) };
    }
  }

  function getClockOffsetMs(senderId: string): number {
    return clockOffsetRef.current.get(senderId) ?? 0;
  }

  function handleClockPing(payload: { id: string; t0: number }) {
    void sendEventRef.current('clock-pong', { id: payload.id, t0: payload.t0, t1: Date.now() });
  }

  function handleClockPong(payload: { id: string; t0: number; t1: number }) {
    const pending = pendingPingsRef.current.get(payload.id);
    if (!pending) return;
    pendingPingsRef.current.delete(payload.id);
    const t2 = Date.now();
    if (payload.t0 !== pending.t0) return;
    const rttMs = t2 - payload.t0;
    const offsetMs = computeClockOffset(payload.t0, payload.t1, t2);
    if (offsetMs === null) return;
    const samples = clockSamplesRef.current.get(pending.senderId) ?? [];
    samples.push({ offsetMs, rttMs });
    if (samples.length > 8) samples.shift();
    clockSamplesRef.current.set(pending.senderId, samples);
    const best = chooseBestClockOffset(samples);
    if (best !== null) clockOffsetRef.current.set(pending.senderId, best);
  }

  function handleIncomingEvent(event: RoomEvent) {
    const gate = gateRef.current;
    if (!gate) return;
    const result = gate.accept(event);
    if (!result.accepted) return;
    const ev = result.event;

    switch (ev.kind) {
      case 'sync': {
        if (modeRef.current === 'watch') {
          setIncomingSync({ key: ev.id, senderId: ev.senderId, payload: ev.payload });
        }
        break;
      }
      case 'sync-request': {
        setSyncRequest({ key: ev.id, requestId: ev.payload.requestId });
        break;
      }
      case 'signal': {
        peerRef.current?.handleSignalEvent(ev.payload, ev.senderId);
        break;
      }
      case 'media-state': {
        peerRef.current?.handleMediaStateEvent(ev.payload, ev.senderId);
        break;
      }
      case 'voice-signal': {
        voice.handleSignal(ev.payload, ev.senderId);
        break;
      }
      case 'voice-state': {
        patchRemoteVoiceState(ev.payload, ev.senderId);
        break;
      }
      case 'queue-state': {
        applyRemoteQueueState(ev.payload);
        break;
      }
      case 'queue-advance': {
        applyRemoteAdvance(ev.payload);
        break;
      }
      case 'history-item': {
        applyHistoryItems([ev.payload]);
        break;
      }
      case 'mode': {
        applyModeLocal(ev.payload.mode);
        break;
      }
      case 'media': {
        applyMediaLocal(ev.payload);
        break;
      }
      case 'link': {
        applyLinkLocal(ev.payload);
        break;
      }
      case 'room-state': {
        const snapshot: RoomStatePayload = ev.payload;
        stateReceivedForRef.current = ev.senderSession;
        applyLinkLocal(snapshot.link);
        applyMediaLocal(snapshot.media);
        applyModeLocal(snapshot.mode);
        if (snapshot.queue) applyRemoteQueueState(snapshot.queue);
        break;
      }
      case 'state-request': {
        const presence = presenceRef.current;
        const other = otherParticipant(presence, userId);
        if (!other || other.userId !== ev.senderId) break;
        if (!isSeniorTo(other, userId, joinedAtRef.current)) break;
        const snapshot: RoomStatePayload = {
          mode: modeRef.current,
          media: mediaRef.current,
          link: linkRef.current,
          queue: queueRef.current,
        };
        void sendEventRef.current('room-state', snapshot);
        break;
      }
      case 'chat': {
        const message: ChatMessage = {
          id: ev.id,
          senderId: ev.senderId,
          authorName: ev.payload.authorName || 'Convidado',
          text: ev.payload.text,
          sentAt: ev.sentAt,
        };
        setMessages((prev) => {
          if (prev.some((item) => item.id === message.id)) return prev;
          const next = [...prev, message];
          return next.length > 200 ? next.slice(next.length - 200) : next;
        });
        break;
      }
      case 'room-closed': {
        if (roomClosedRef.current) break;
        roomClosedRef.current = true;
        clearHistoryLocal();
        onRoomClosedRef.current();
        break;
      }
      case 'clock-ping': {
        handleClockPing(ev.payload);
        break;
      }
      case 'clock-pong': {
        handleClockPong(ev.payload);
        break;
      }
    }
  }

  const handleIncomingEventRef = useRef(handleIncomingEvent);
  handleIncomingEventRef.current = handleIncomingEvent;

  // ── Canal Realtime (presença + eventos pequenos) ─────────────────────────
  useEffect(() => {
    if (roomClosedRef.current) return;
    const gate = new EventGate(access.id, userId);
    gateRef.current = gate;
    const channel = new RoomChannel(
      supabase,
      access.id,
      userId,
      {
        userId,
        name: displayName,
        role: access.role,
        joinedAt: joinedAtRef.current,
        sessionId: senderSessionRef.current,
      },
      {
        onStatus: (status, detail) => {
          realtimeStatusRef.current = status;
          setRealtimeStatus(status);
          if (status === 'connected') {
            setChannelIssue(null);
            return;
          }
          const lower = (detail ?? '').toLowerCase();
          if (
            lower.includes('permission') ||
            lower.includes('not allowed') ||
            lower.includes('unauthorized') ||
            lower.includes('forbidden') ||
            lower.includes('row-level security')
          ) {
            setChannelIssue(
              'O canal privado da sala recusou a conexão. Confirme se o arquivo supabase/schema.sql foi aplicado por completo (políticas de Realtime Authorization).',
            );
          } else if (detail === 'offline') {
            setChannelIssue('Você está sem internet. Vamos reconectar automaticamente quando a conexão voltar.');
          } else if (status === 'reconnecting') {
            setChannelIssue('Conexão instável. Tentando reconectar à sala…');
          } else if (status === 'disconnected') {
            setChannelIssue('Não foi possível conectar ao canal da sala. Tentando novamente…');
          }
        },
        onEvent: (event) => handleIncomingEventRef.current(event),
        onPresence: (users) => {
          presenceRef.current = users;
          setPresenceUsers(users);
        },
      },
    );
    channelRef.current = channel;
    channel.start();

    return () => {
      channelRef.current = null;
      gateRef.current = null;
      gate.reset();
      channel.dispose();
    };
    // O canal é recriado apenas quando a identidade da sala/sessão muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.id, access.role, userId, displayName, supabase]);

  // ── Histórico da sala: carrega o que já foi visto e acompanha em tempo real ─
  useEffect(() => {
    let cancelled = false;
    void listWatchHistory(supabase, access.id)
      .then((items) => {
        if (cancelled) return;
        applyHistoryItems(items);
      })
      .catch(() => {
        // Sem a migração do histórico, a sala continua funcionando; os eventos
        // em tempo real ainda mantêm a lista enquanto a sessão estiver aberta.
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.id, supabase]);

  // ── Presença: primeiro nome, estado de "parceiro sumiu" e limpeza de mídia ─
  useEffect(() => {
    if (otherUser) {
      hadPartnerRef.current = true;
      setPartnerLost(false);
      setLastPartnerName(otherUser.name);
      return;
    }
    if (!hadPartnerRef.current || realtimeStatus !== 'connected') return;
    setPartnerLost(true);
    const timer = window.setTimeout(() => {
      hadPartnerRef.current = false;
      setPartnerLost(false);
      peerRef.current?.handlePeerLeft();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [otherUser, realtimeStatus]);

  // ── Relógios: estima o offset entre os dispositivos via ping/pong ─────────
  useEffect(() => {
    if (!otherUser || realtimeStatus !== 'connected') {
      pendingPingsRef.current.clear();
      return;
    }
    let cancelled = false;
    const sendPing = () => {
      if (cancelled) return;
      const now = Date.now();
      for (const [id, pending] of pendingPingsRef.current) {
        if (now - pending.t0 > 10_000) pendingPingsRef.current.delete(id);
      }
      const id = crypto.randomUUID();
      pendingPingsRef.current.set(id, { senderId: otherUser.userId, t0: now });
      void sendEventRef.current('clock-ping', { id, t0: now });
    };
    sendPing();
    const first = window.setTimeout(sendPing, 350);
    const second = window.setTimeout(sendPing, 900);
    const interval = window.setInterval(sendPing, 15_000);
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearTimeout(second);
      window.clearInterval(interval);
    };
  }, [otherUser, realtimeStatus]);

  // ── Estado inicial: quem entra depois pede o snapshot ao participante mais antigo
  const otherIsOnline = Boolean(otherUser);
  useEffect(() => {
    if (!otherUser || realtimeStatus !== 'connected') return;
    if (isSeniorTo(otherUser, userId, joinedAtRef.current)) return;
    if (stateReceivedForRef.current === otherUser.sessionId) return;

    let cancelled = false;
    let retryTimer: number | null = null;
    const requestState = () => {
      if (cancelled) return;
      void sendEventRef
        .current('state-request', { requestId: crypto.randomUUID() })
        .then((ok) => {
          if (ok && !cancelled && stateReceivedForRef.current !== otherUser.sessionId) {
            retryTimer = window.setTimeout(() => {
              if (stateReceivedForRef.current !== otherUser.sessionId) requestState();
            }, 2200);
          }
        });
    };
    requestState();
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otherUser?.userId, otherUser?.sessionId, realtimeStatus]);

  // ── Ações locais ──────────────────────────────────────────────────────────

  function changeMode(next: Mode) {
    if (modeRef.current === next) return;
    applyModeLocal(next);
    void sendEventRef.current('mode', { mode: next });
  }

  function shareLink(input: { title: string; url: string }): ShareLinkResult {
    let selection;
    try {
      selection = selectionFromInput(input.title, input.url, { id: userId, name: displayName });
    } catch (error) {
      return {
        ok: false,
        error: error instanceof MediaValidationError ? error.message : 'Não foi possível validar essa URL.',
      };
    }

    const { link: nextLink, media: nextMedia } = selection;
    applyLinkLocal(nextLink);

    void (async () => {
      await sendEventRef.current('link', nextLink);
      if (nextMedia) {
        applyMediaLocal(nextMedia);
        await sendEventRef.current('media', nextMedia);
        if (modeRef.current !== 'watch') {
          applyModeLocal('watch');
          await sendEventRef.current('mode', { mode: 'watch' });
        }
      } else if (modeRef.current !== 'link') {
        applyModeLocal('link');
        await sendEventRef.current('mode', { mode: 'link' });
      }
    })();

    return { ok: true, link: nextLink, media: nextMedia };
  }

  function useLinkInPlayer() {
    const current = linkRef.current;
    if (!current || !isEmbeddableProvider(current.provider)) return;
    const nextMedia: MediaSelection = {
      provider: current.provider,
      providerId: current.providerId,
      providerHash: current.providerHash,
      title: current.title,
      url: current.url,
      sharedById: current.sharedById,
      sharedByName: current.sharedByName,
    };
    applyMediaLocal(nextMedia);
    void (async () => {
      await sendEventRef.current('media', nextMedia);
      if (modeRef.current !== 'watch') {
        applyModeLocal('watch');
        await sendEventRef.current('mode', { mode: 'watch' });
      }
    })();
  }

  function addToQueue(input: { title: string; url: string }): QueueAddResult {
    let selection;
    try {
      selection = selectionFromInput(input.title, input.url, { id: userId, name: displayName });
    } catch (error) {
      return {
        ok: false,
        error: error instanceof MediaValidationError ? error.message : 'Não foi possível validar essa URL.',
      };
    }

    if (!selection.media) {
      return { ok: false, error: 'Só vídeos do YouTube, Vimeo ou mídia direta podem ser adicionados à fila.' };
    }

    const key = mediaKey(selection.media);
    if (mediaRef.current && mediaKey(mediaRef.current) === key) {
      return { ok: false, error: 'Esse vídeo já está em reprodução.' };
    }
    if (queueContainsMedia(queueRef.current, key)) {
      return { ok: false, error: 'Esse vídeo já está na fila.' };
    }
    if (queueRef.current.items.length >= MAX_QUEUE_ITEMS) {
      return { ok: false, error: `A fila está cheia (máximo de ${MAX_QUEUE_ITEMS} vídeos).` };
    }

    const item: QueueItem = {
      id: crypto.randomUUID(),
      media: selection.media,
      addedById: userId,
      addedByName: displayName,
      addedAt: Date.now(),
    };
    const next = appendQueueItem(queueRef.current, item);
    if (!next) {
      return { ok: false, error: `A fila está cheia (máximo de ${MAX_QUEUE_ITEMS} vídeos).` };
    }
    applyLocalQueue(next, true);
    return { ok: true, item };
  }

  function removeFromQueue(itemId: string) {
    const next = removeQueueItem(queueRef.current, itemId, userId);
    applyLocalQueue(next, true);
  }

  function voteSkip() {
    const currentMedia = mediaRef.current;
    if (!currentMedia) return;
    if (queueRef.current.items.length === 0) return;
    const next = toggleSkipVote(queueRef.current, mediaKey(currentMedia), userId);
    applyLocalQueue(next, true);
  }

  function forceSkip() {
    if (access.role !== 'host') return;
    if (!mediaRef.current || queueRef.current.items.length === 0) return;
    advanceQueue(userId);
  }

  function playFirstFromQueue() {
    if (mediaRef.current || queueRef.current.items.length === 0) return;
    advanceQueue(userId);
  }

  function handleVideoEnded(endedKey?: string): boolean {
    if (endedKey && endedKey !== mediaKey(mediaRef.current)) return false;
    if (!mediaRef.current || queueRef.current.items.length === 0) return false;
    advanceQueue(userId);
    return true;
  }

  function consumeAutoPlay(key: string): boolean {
    const pending = autoPlayRef.current;
    if (!pending || pending.key !== key) return false;
    autoPlayRef.current = null;
    return true;
  }

  async function sendChat(text: string): Promise<boolean> {
    const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!cleaned) return false;
    const sent = await sendEventRef.current('chat', { text: cleaned, authorName: displayName });
    if (!sent) return false;
    setMessages((prev) => {
      const next = [
        ...prev,
        {
          id: crypto.randomUUID(),
          senderId: userId,
          authorName: displayName,
          text: cleaned,
          sentAt: Date.now(),
        },
      ];
      return next.length > 200 ? next.slice(next.length - 200) : next;
    });
    return true;
  }

  function sendSync(payload: SyncPayload): void {
    void sendEventRef.current('sync', payload);
  }

  function patchRemoteVoiceState(payload: { active: boolean; muted: boolean }, senderId: string) {
    if (!otherUser || senderId !== otherUser.userId) return;
    setRemoteVoice({ active: payload.active, muted: payload.muted });
  }

  function requestSyncState(): void {
    void sendEventRef.current('sync-request', { requestId: crypto.randomUUID() });
  }

  async function notifyRoomClosed(): Promise<void> {
    try {
      await sendEventRef.current('room-closed', {});
    } catch {
      // A sala será encerrada de qualquer forma; o outro participante percebe pela presença.
    }
  }

  function reconnectNow(): void {
    channelRef.current?.reconnectNow();
  }

  // ── Votação para pular: avança quando todos os presentes já votaram ───────
  const presenceVoterIds = presenceUsers.map((user) => user.userId);
  if (!presenceVoterIds.includes(userId)) presenceVoterIds.push(userId);
  const presenceVoterKey = presenceVoterIds.slice().sort().join(',');

  useEffect(() => {
    if (!media || queueState.items.length === 0) return;
    const currentKey = mediaKey(media);
    if (queueState.votesFor !== currentKey) return;
    const voterIds = presenceVoterKey ? presenceVoterKey.split(',') : [userId];
    if (!hasPassedSkipVote(queueState, currentKey, voterIds)) return;
    if (lastAutoAdvanceKeyRef.current === currentKey) return;
    lastAutoAdvanceKeyRef.current = currentKey;
    advanceQueue(userId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueState, media, presenceVoterKey, userId]);

  const isSenior = isSeniorTo(otherUser, userId, joinedAtRef.current);

  // Registra o vídeo sincronizado quando ele começa a ser visto no modo Vídeo.
  // Só o líder de sincronização grava, para não duplicar o registro entre os
  // dois participantes; o item é replicado pelo canal em tempo real.
  useEffect(() => {
    if (mode !== 'watch' || !media || !isSenior) return;
    const key = mediaKey(media);
    if (!key || lastRecordedHistoryKeyRef.current === key) return;
    lastRecordedHistoryKeyRef.current = key;

    void (async () => {
      try {
        const saved = await recordWatchHistory(supabase, access.id, media, displayName);
        if (saved) {
          applyHistoryItems([saved]);
          void sendEventRef.current('history-item', saved);
          return;
        }
      } catch {
        // Sem persistência disponível: mantém o histórico local e em tempo real.
      }
      const fallback: WatchHistoryItem = {
        mediaKey: key,
        media,
        watchedAt: Date.now(),
        watchedByName: displayName,
      };
      applyHistoryItems([fallback]);
      void sendEventRef.current('history-item', fallback);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, media, isSenior, access.id, supabase, displayName, userId]);

  let connection: ConnectionStatus;
  if (realtimeStatus === 'connected') {
    if (otherIsOnline) connection = 'connected';
    else if (partnerLost) connection = 'reconnecting';
    else connection = 'waiting';
  } else if (realtimeStatus === 'connecting') {
    connection = 'connecting';
  } else if (realtimeStatus === 'reconnecting') {
    connection = 'reconnecting';
  } else {
    connection = 'disconnected';
  }

  return {
    connection,
    realtimeStatus,
    channelIssue,
    presenceUsers,
    otherUser,
    partnerName: otherUser?.name ?? lastPartnerName,
    mode,
    media,
    link,
    messages,
    peer,
    voice,
    remoteVoice,
    incomingSync,
    syncRequest,
    selfId: userId,
    isHost: access.role === 'host',
    isSyncLeader: isSenior,
    queue: queueState,
    history,
    sendSync,
    requestSyncState,
    getClockOffsetMs,
    changeMode,
    shareLink,
    useLinkInPlayer,
    addToQueue,
    removeFromQueue,
    voteSkip,
    forceSkip,
    playFirstFromQueue,
    handleVideoEnded,
    consumeAutoPlay,
    sendChat,
    notifyRoomClosed,
    reconnectNow,
    clearSyncRequest: () => setSyncRequest(null),
  };
}

export type RoomSession = ReturnType<typeof useRoomSession>;
