import { describe, expect, it } from 'vitest';
import { EventGate, parseRoomEvent, type RoomEventKind, type RoomEventPayloads } from './events';

const ROOM_ID = '11111111-1111-4111-8111-111111111111';
const SELF_ID = 'user-self-0001';
const OTHER_ID = 'user-other-0002';

let counter = 0;

function makeEvent<K extends RoomEventKind>(
  kind: K,
  payload: RoomEventPayloads[K],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  counter += 1;
  return {
    v: 1,
    id: `evt-${String(counter).padStart(6, '0')}`,
    roomId: ROOM_ID,
    senderId: OTHER_ID,
    senderSession: 'session-aaaa-0001',
    seq: counter,
    sentAt: Date.now(),
    kind,
    payload,
    ...overrides,
  };
}

const validMedia: RoomEventPayloads['media'] = {
  provider: 'youtube',
  providerId: 'dQw4w9WgXcQ',
  title: 'Vídeo de teste',
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
};

const validLink: RoomEventPayloads['link'] = {
  provider: 'external',
  providerLabel: 'exemplo.com',
  title: 'Site de exemplo',
  url: 'https://exemplo.com/pagina',
  sharedById: OTHER_ID,
  sharedByName: 'Convidado',
  sharedAt: 1_700_000_000_000,
};

const validQueueState: RoomEventPayloads['queue-state'] = {
  version: 2,
  updatedBy: OTHER_ID,
  items: [
    {
      id: 'item-0001',
      media: validMedia,
      addedById: OTHER_ID,
      addedByName: 'Convidado',
      addedAt: 1_700_000_000_000,
    },
  ],
  votes: [SELF_ID],
  votesFor: `youtube|dQw4w9WgXcQ||${validMedia.url}`,
};

const validQueueAdvance: RoomEventPayloads['queue-advance'] = {
  fromKey: `youtube|dQw4w9WgXcQ||${validMedia.url}`,
  next: validMedia,
  queue: { ...validQueueState, version: 3, items: [], votes: [], votesFor: '' },
};

describe('parseRoomEvent · envelopes válidos', () => {
  it('aceita um evento de sincronização bem formado', () => {
    const raw = makeEvent('sync', { action: 'play', position: 12.5, referenceTime: 1_700_000_000_000, playing: true });
    const event = parseRoomEvent(raw);
    expect(event).not.toBeNull();
    expect(event?.kind).toBe('sync');
    if (event?.kind === 'sync') {
      expect(event.payload.action).toBe('play');
      expect(event.payload.position).toBe(12.5);
    }
  });

  it('aceita chat, modo, mídia, link, snapshot e relógio', () => {
    const cases: Array<[RoomEventKind, RoomEventPayloads[RoomEventKind]]> = [
      ['chat', { text: '  oi   gente  ', authorName: ' Ana ' }],
      ['mode', { mode: 'screen' }],
      ['media', validMedia],
      ['link', validLink],
      ['room-state', { mode: 'watch', media: validMedia, link: null, queue: validQueueState }],
      ['queue-state', validQueueState],
      ['queue-advance', validQueueAdvance],
      ['sync-request', { requestId: 'req-0001' }],
      ['state-request', { requestId: 'req-0002' }],
      ['clock-ping', { id: 'ping-0001', t0: 1_700_000_000_000 }],
      ['clock-pong', { id: 'ping-0001', t0: 1_700_000_000_000, t1: 1_700_000_000_050 }],
      ['room-closed', {}],
      ['media-state', { sharing: false, reason: 'user' }],
      ['voice-state', { active: true, muted: false }],
    ];

    for (const [kind, payload] of cases) {
      const event = parseRoomEvent(makeEvent(kind, payload));
      expect(event, kind).not.toBeNull();
      expect(event?.kind, kind).toBe(kind);
    }
  });

  it('normaliza espaços no chat', () => {
    const event = parseRoomEvent(makeEvent('chat', { text: '  oi   gente  ', authorName: ' Ana ' }));
    expect(event?.kind).toBe('chat');
    if (event?.kind === 'chat') {
      expect(event.payload).toEqual({ text: 'oi gente', authorName: 'Ana' });
    }
  });

  it('aceita sinalização WebRTC com candidato ICE nulo', () => {
    const offer = parseRoomEvent(
      makeEvent('signal', {
        target: SELF_ID,
        sessionId: 'abc12345-0000-4000-8000-1234567890ab',
        type: 'offer',
        sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\n',
      }),
    );
    expect(offer).not.toBeNull();

    const ice = parseRoomEvent(
      makeEvent('signal', {
        target: SELF_ID,
        sessionId: 'abc12345-0000-4000-8000-1234567890ab',
        type: 'ice',
        candidate: null,
      }),
    );
    expect(ice).not.toBeNull();
    if (ice?.kind === 'signal' && ice.payload.type === 'ice') {
      expect(ice.payload.candidate).toBeNull();
    }

    const voiceOffer = parseRoomEvent(
      makeEvent('voice-signal', {
        target: SELF_ID,
        sessionId: 'abc12345-0000-4000-8000-1234567890ab',
        type: 'offer',
        sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\n',
      }),
    );
    expect(voiceOffer).not.toBeNull();
    expect(voiceOffer?.kind).toBe('voice-signal');
  });
});

describe('parseRoomEvent · rejeições', () => {
  const syncPayload: RoomEventPayloads['sync'] = {
    action: 'play',
    position: 1,
    referenceTime: 1_700_000_000_000,
    playing: true,
  };

  it('aceita history-item válido e rejeita chave divergente', () => {
    const historyPayload: RoomEventPayloads['history-item'] = {
      mediaKey: 'youtube|dQw4w9WgXcQ||https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      media: validMedia,
      watchedAt: 1_700_000_000_000,
      watchedByName: 'Ana',
    };
    const parsed = parseRoomEvent(makeEvent('history-item', historyPayload));
    expect(parsed?.kind).toBe('history-item');
    expect(parsed?.payload).toEqual(historyPayload);

    const mismatch = parseRoomEvent(
      makeEvent('history-item', { ...historyPayload, mediaKey: 'youtube|outro||https://www.youtube.com/watch?v=outro' }),
    );
    expect(mismatch).toBeNull();
  });

  it('rejeita envelopes inválidos', () => {
    expect(parseRoomEvent(null)).toBeNull();
    expect(parseRoomEvent('texto')).toBeNull();
    expect(parseRoomEvent([])).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', syncPayload, { v: 2 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', syncPayload, { id: 'x' }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', syncPayload, { roomId: 'sala com espaço' }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', syncPayload, { seq: 0 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', syncPayload, { seq: 1.5 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', syncPayload, { sentAt: -1 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', syncPayload, { senderSession: '' }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', syncPayload, { kind: 'desconhecido' }))).toBeNull();
  });

  it('rejeita payloads inválidos por tipo', () => {
    expect(parseRoomEvent(makeEvent('sync', { ...syncPayload, action: 'reiniciar' } as never))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', { ...syncPayload, position: -1 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', { ...syncPayload, position: 8 * 24 * 3600 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', { ...syncPayload, referenceTime: 0 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync', { ...syncPayload, playing: 'sim' } as never))).toBeNull();

    expect(parseRoomEvent(makeEvent('mode', { mode: 'cinema' } as never))).toBeNull();
    expect(parseRoomEvent(makeEvent('chat', { text: '   ', authorName: 'Ana' }))).toBeNull();
    expect(parseRoomEvent(makeEvent('chat', { text: 'oi', authorName: '' }))).toBeNull();
    expect(parseRoomEvent(makeEvent('chat', { text: 'x'.repeat(501), authorName: 'Ana' }))).toBeNull();

    expect(parseRoomEvent(makeEvent('clock-ping', { id: 'ping-0001', t0: 0 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('sync-request', { requestId: 'ab' }))).toBeNull();
    expect(parseRoomEvent(makeEvent('state-request', { requestId: 12 } as never))).toBeNull();
  });

  it('rejeita fila e avanços de fila malformados', () => {
    expect(parseRoomEvent(makeEvent('queue-state', { ...validQueueState, version: -1 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('queue-state', { ...validQueueState, version: 1.5 }))).toBeNull();
    expect(parseRoomEvent(makeEvent('queue-state', { ...validQueueState, updatedBy: '' }))).toBeNull();
    expect(
      parseRoomEvent(
        makeEvent('queue-state', {
          ...validQueueState,
          items: [...validQueueState.items, ...validQueueState.items],
        }),
      ),
    ).toBeNull();
    expect(
      parseRoomEvent(
        makeEvent('queue-state', {
          ...validQueueState,
          items: [{ ...validQueueState.items[0], media: { ...validMedia, url: 'javascript:alert(1)' } }],
        } as never),
      ),
    ).toBeNull();
    expect(parseRoomEvent(makeEvent('queue-state', { ...validQueueState, votes: ['x'] }))).toBeNull();
    expect(parseRoomEvent(makeEvent('queue-state', { ...validQueueState, votesFor: 12 } as never))).toBeNull();

    expect(parseRoomEvent(makeEvent('queue-advance', { ...validQueueAdvance, fromKey: 12 } as never))).toBeNull();
    expect(
      parseRoomEvent(
        makeEvent('queue-advance', {
          ...validQueueAdvance,
          next: { ...validMedia, url: 'https://exemplo.com/filme.mp4' },
        }),
      ),
    ).toBeNull();
    expect(
      parseRoomEvent(makeEvent('queue-advance', { ...validQueueAdvance, queue: { ...validQueueState, version: -2 } })),
    ).toBeNull();
    expect(parseRoomEvent(makeEvent('queue-advance', { ...validQueueAdvance, next: null }))).not.toBeNull();
    expect(
      parseRoomEvent(
        makeEvent('room-state', {
          mode: 'watch',
          media: null,
          link: null,
          queue: { ...validQueueState, updatedBy: '' },
        }),
      ),
    ).toBeNull();
  });

  it('rejeita mídia e links que não correspondem ao provedor classificado', () => {
    // Diz ser YouTube, mas a URL é de um site externo.
    expect(
      parseRoomEvent(makeEvent('media', { ...validMedia, url: 'https://exemplo.com/filme.mp4' })),
    ).toBeNull();
    // Diz ser mídia direta, mas a URL é do YouTube.
    expect(parseRoomEvent(makeEvent('media', { ...validMedia, provider: 'direct' as const }))).toBeNull();
    // Link externo com URL de vídeo direto.
    expect(
      parseRoomEvent(makeEvent('link', { ...validLink, url: 'https://cdn.exemplo.com/video.mp4' })),
    ).toBeNull();
    // Link sem autor.
    expect(parseRoomEvent(makeEvent('link', { ...validLink, sharedById: '' }))).toBeNull();
    // Snapshot com mídia inválida.
    expect(
      parseRoomEvent(makeEvent('room-state', { mode: 'watch', media: { ...validMedia, url: 'javascript:alert(1)' }, link: null })),
    ).toBeNull();
  });

  it('rejeita sinalização malformada', () => {
    const baseSignal = {
      target: SELF_ID,
      sessionId: 'abc12345-0000-4000-8000-1234567890ab',
    };
    expect(parseRoomEvent(makeEvent('signal', { ...baseSignal, target: 'ab', type: 'bye' } as never))).toBeNull();
    expect(parseRoomEvent(makeEvent('signal', { ...baseSignal, sessionId: 'curta', type: 'bye' } as never))).toBeNull();
    expect(parseRoomEvent(makeEvent('signal', { ...baseSignal, type: 'offer', sdp: 'curto' }))).toBeNull();
    expect(parseRoomEvent(makeEvent('signal', { ...baseSignal, type: 'desconhecido' } as never))).toBeNull();
    expect(
      parseRoomEvent(makeEvent('signal', { ...baseSignal, type: 'ice', candidate: { sdpMid: '0' } } as never)),
    ).toBeNull();
    expect(parseRoomEvent(makeEvent('voice-signal', { ...baseSignal, type: 'offer', sdp: 'curto' }))).toBeNull();
    expect(parseRoomEvent(makeEvent('voice-state', { active: 'sim', muted: false } as never))).toBeNull();
    expect(parseRoomEvent(makeEvent('voice-state', { active: true } as never))).toBeNull();
  });
});

describe('EventGate', () => {
  it('aceita evento válido de outra pessoa na mesma sala', () => {
    const gate = new EventGate(ROOM_ID, SELF_ID);
    const result = gate.accept(makeEvent('mode', { mode: 'link' }));
    expect(result.accepted).toBe(true);
  });

  it('descarta evento inválido, da própria pessoa e de outra sala', () => {
    const gate = new EventGate(ROOM_ID, SELF_ID);
    expect(gate.accept({ nada: true })).toEqual({ accepted: false, reason: 'invalid' });
    expect(gate.accept(makeEvent('mode', { mode: 'link' }, { senderId: SELF_ID }))).toEqual({
      accepted: false,
      reason: 'self',
    });
    expect(
      gate.accept(makeEvent('mode', { mode: 'link' }, { roomId: '22222222-2222-4222-8222-222222222222' })),
    ).toEqual({ accepted: false, reason: 'wrong-room' });
  });

  it('descarta duplicatas pelo id', () => {
    const gate = new EventGate(ROOM_ID, SELF_ID);
    const raw = makeEvent('mode', { mode: 'screen' });
    expect(gate.accept(raw).accepted).toBe(true);
    expect(gate.accept(raw)).toEqual({ accepted: false, reason: 'duplicate' });
  });

  it('descarta eventos ordenados com sequência antiga, mas mantém os não ordenados', () => {
    const gate = new EventGate(ROOM_ID, SELF_ID);
    const newer = makeEvent('media', validMedia, { seq: 10 });
    const older = makeEvent('mode', { mode: 'link' }, { seq: 9 });
    const chat = makeEvent('chat', { text: 'oi', authorName: 'Ana' }, { seq: 3 });

    expect(gate.accept(newer).accepted).toBe(true);
    expect(gate.accept(older)).toEqual({ accepted: false, reason: 'stale-sequence' });
    // Chat não entra na ordenação por sequência.
    expect(gate.accept(chat).accepted).toBe(true);
    // Um evento ordenado com sequência maior é aceito.
    expect(gate.accept(makeEvent('link', validLink, { seq: 11 })).accepted).toBe(true);
  });

  it('reinicia a sequência quando o remetente abre uma nova sessão', () => {
    const gate = new EventGate(ROOM_ID, SELF_ID);
    expect(gate.accept(makeEvent('mode', { mode: 'link' }, { seq: 50 })).accepted).toBe(true);
    expect(gate.accept(makeEvent('media', validMedia, { seq: 2 }))).toEqual({
      accepted: false,
      reason: 'stale-sequence',
    });

    const reloaded = makeEvent('mode', { mode: 'watch' }, { seq: 1, senderSession: 'session-bbbb-0002' });
    const result = gate.accept(reloaded);
    expect(result.accepted).toBe(true);
    if (result.accepted) {
      expect(result.event.kind).toBe('mode');
    }
  });

  it('limita a memória de ids vistos e volta a aceitar um id antigo depois de descartá-lo', () => {
    const gate = new EventGate(ROOM_ID, SELF_ID, 2);
    const first = makeEvent('chat', { text: 'um', authorName: 'Ana' });
    const second = makeEvent('chat', { text: 'dois', authorName: 'Ana' });
    const third = makeEvent('chat', { text: 'três', authorName: 'Ana' });

    expect(gate.accept(first).accepted).toBe(true);
    expect(gate.accept(second).accepted).toBe(true);
    expect(gate.accept(third).accepted).toBe(true);
    // O id mais antigo saiu da fila de vistos.
    expect(gate.accept(first).accepted).toBe(true);
  });

  it('reset limpa o estado dos remetentes', () => {
    const gate = new EventGate(ROOM_ID, SELF_ID);
    expect(gate.accept(makeEvent('mode', { mode: 'link' }, { seq: 10 })).accepted).toBe(true);
    gate.reset();
    expect(gate.accept(makeEvent('media', validMedia, { seq: 5 })).accepted).toBe(true);
  });
});
