import { useEffect, useRef, useState } from 'react';
import { acquireDisplayStream, type DisplayCaptureResult } from '../lib/displayCapture';
import type { MediaStatePayload, SignalPayload } from '../lib/events';
import { mediaErrorMessage } from '../lib/errors';
import { appEnv } from '../lib/env';
import { ScreenAudioMixer } from '../services/audioMixer';

export type SharePhase = 'idle' | 'starting' | 'connecting' | 'connected' | 'reconnecting' | 'failed';
export type ConnectionPath = 'direct' | 'relay' | 'unknown' | null;

export interface LocalShareState {
  active: boolean;
  phase: SharePhase;
  previewStream: MediaStream | null;
  path: ConnectionPath;
  hasDisplayAudio: boolean;
  error: string | null;
  warning: string | null;
  endedByBrowser: boolean;
}

export interface RemoteShareState {
  active: boolean;
  phase: SharePhase;
  stream: MediaStream | null;
  path: ConnectionPath;
  error: string | null;
  hasDisplayAudio: boolean;
}

const INITIAL_LOCAL: LocalShareState = {
  active: false,
  phase: 'idle',
  previewStream: null,
  path: null,
  hasDisplayAudio: false,
  error: null,
  warning: null,
  endedByBrowser: false,
};

const INITIAL_REMOTE: RemoteShareState = {
  active: false,
  phase: 'idle',
  stream: null,
  path: null,
  error: null,
  hasDisplayAudio: false,
};

interface PeerSession {
  pc: RTCPeerConnection;
  role: 'offerer' | 'receiver';
  sessionId: string;
  remoteUserId: string;
  remoteStream: MediaStream | null;
  pendingCandidates: RTCIceCandidateInit[];
  hasRemoteDescription: boolean;
  recoveryAttempts: number;
  recoveryTimer: ReturnType<typeof setTimeout> | null;
  closed: boolean;
}

interface LocalCapture {
  mixer: ScreenAudioMixer | null;
  displayStream: MediaStream;
  outgoingStream: MediaStream;
  sessionId: string;
  remoteUserId: string;
  onVideoEnded: (() => void) | null;
}

interface PeerMediaOptions {
  selfId: string;
  otherUserId: string | null;
  sendSignal: (signal: SignalPayload) => void;
  sendMediaState: (payload: MediaStatePayload) => void;
}

function remoteFailureMessage(): string {
  return 'A transmissão não chegou até você: a conexão direta entre as redes falhou (é comum em redes móveis ou corporativas). Peça para a pessoa tentar de novo pelo botão “Tentar novamente” ou usem os modos “Vídeo sincronizado” ou “Escolher link”.';
}

function localFailureMessage(): string {
  return 'Não foi possível conectar a transmissão até a outra pessoa: a conexão direta entre as redes falhou (é comum em redes móveis ou corporativas). Tente novamente ou usem os modos “Vídeo sincronizado” ou “Escolher link”.';
}

function createId(): string {
  return crypto.randomUUID();
}

/**
 * Cria e tenta retomar o AudioContext ainda dentro do gesto de clique. Se o
 * seletor de tela demorar e o gesto expirar, o contexto poderia ficar suspenso
 * e tanto o áudio da tela quanto o microfone sairiam mudos.
 */
function createPrewarmedAudioContext(): AudioContext | null {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
}

export function usePeerMedia({ selfId, otherUserId, sendSignal, sendMediaState }: PeerMediaOptions) {
  const [localShare, setLocalShare] = useState<LocalShareState>(INITIAL_LOCAL);
  const [remoteShare, setRemoteShare] = useState<RemoteShareState>(INITIAL_REMOTE);

  const mountedRef = useRef(true);
  const localRef = useRef<LocalCapture | null>(null);
  const sessionRef = useRef<PeerSession | null>(null);
  const otherIdRef = useRef<string | null>(otherUserId);
  const sendSignalRef = useRef(sendSignal);
  const sendMediaStateRef = useRef(sendMediaState);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const earlyCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const remoteActiveRef = useRef(false);
  const startingRef = useRef(false);

  sendSignalRef.current = sendSignal;
  sendMediaStateRef.current = sendMediaState;
  otherIdRef.current = otherUserId;

  function patchLocal(patch: Partial<LocalShareState> | ((prev: LocalShareState) => Partial<LocalShareState>)) {
    if (!mountedRef.current) return;
    setLocalShare((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }));
  }

  function patchRemote(patch: Partial<RemoteShareState> | ((prev: RemoteShareState) => Partial<RemoteShareState>)) {
    if (!mountedRef.current) return;
    setRemoteShare((prev) => {
      const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
      remoteActiveRef.current = next.active;
      return next;
    });
  }

  function resetRemoteState(patch: Partial<RemoteShareState> = {}) {
    remoteActiveRef.current = patch.active ?? false;
    if (!mountedRef.current) return;
    setRemoteShare({ ...INITIAL_REMOTE, ...patch });
  }

  function clearSessionRecoveryTimer(session: PeerSession) {
    if (session.recoveryTimer !== null) {
      clearTimeout(session.recoveryTimer);
      session.recoveryTimer = null;
    }
  }

  function closeSessionInternal(session: PeerSession, notifyRemote: boolean) {
    if (session.closed) return;
    session.closed = true;
    clearSessionRecoveryTimer(session);
    if (notifyRemote && session.role === 'offerer') {
      sendSignalRef.current({
        target: session.remoteUserId,
        type: 'bye',
        sessionId: session.sessionId,
      });
    }
    if (sessionRef.current === session) sessionRef.current = null;
    session.pc.onicecandidate = null;
    session.pc.ontrack = null;
    session.pc.onconnectionstatechange = null;
    session.pc.oniceconnectionstatechange = null;
    try {
      session.pc.close();
    } catch {
      // já fechada
    }
    if (session.remoteStream) {
      session.remoteStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // faixa já encerrada
        }
      });
    }
  }

  function cleanupCapture(capture: LocalCapture) {
    if (capture.onVideoEnded) {
      capture.displayStream.getVideoTracks().forEach((track) => track.removeEventListener('ended', capture.onVideoEnded!));
      capture.onVideoEnded = null;
    }
    try {
      capture.mixer?.close();
    } catch {
      // mixer já fechado
    }
    capture.displayStream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // faixa já encerrada
      }
    });
  }

  function broadcastMediaState(capture: LocalCapture) {
    sendMediaStateRef.current({
      sharing: true,
      hasDisplayAudio: capture.mixer?.hasDisplayAudio ?? capture.displayStream.getAudioTracks().length > 0,
    });
  }

  function setLocalPhaseForSession(session: PeerSession, phase: SharePhase) {
    const capture = localRef.current;
    if (!capture || capture.sessionId !== session.sessionId) return;
    patchLocal({ phase });
  }

  function setRemotePhaseForSession(session: PeerSession, phase: SharePhase) {
    if (sessionRef.current !== session) return;
    patchRemote({ active: true, phase });
  }

  function markSessionFailed(session: PeerSession) {
    if (sessionRef.current !== session || session.closed) return;
    clearSessionRecoveryTimer(session);
    if (session.role === 'offerer') {
      const capture = localRef.current;
      if (capture && capture.sessionId === session.sessionId) {
        patchLocal({ phase: 'failed', error: localFailureMessage() });
      }
    } else {
      patchRemote({ active: true, phase: 'failed', error: remoteFailureMessage() });
    }
  }

  async function detectPath(session: PeerSession) {
    if (session.closed || sessionRef.current !== session) return;
    if (session.pc.connectionState !== 'connected') return;
    try {
      const stats = await session.pc.getStats();
      const reports = new Map<string, Record<string, unknown>>();
      stats.forEach((report) => {
        reports.set(report.id, report as unknown as Record<string, unknown>);
      });

      let selectedPairId: string | null = null;
      for (const report of reports.values()) {
        if (report.type === 'transport' && typeof report.selectedCandidatePairId === 'string') {
          selectedPairId = report.selectedCandidatePairId;
        }
      }

      let pair = selectedPairId ? reports.get(selectedPairId) : undefined;
      if (!pair || pair.state !== 'succeeded') {
        const succeeded = [...reports.values()].filter(
          (report) => report.type === 'candidate-pair' && report.state === 'succeeded',
        );
        pair = succeeded.find((report) => report.nominated === true || report.selected === true) ?? succeeded[0];
      }
      if (!pair) return;

      const localCandidate = reports.get(String(pair.localCandidateId));
      const remoteCandidate = reports.get(String(pair.remoteCandidateId));
      const usesRelay =
        localCandidate?.candidateType === 'relay' || remoteCandidate?.candidateType === 'relay';
      const path: ConnectionPath = usesRelay ? 'relay' : 'direct';

      if (sessionRef.current !== session || session.closed) return;
      if (session.role === 'offerer') {
        const capture = localRef.current;
        if (capture && capture.sessionId === session.sessionId) patchLocal({ path });
      } else {
        patchRemote({ path });
      }
    } catch {
      // getStats pode falhar em navegadores antigos; a conexão continua normalmente
    }
  }

  function schedulePathDetection(session: PeerSession, delay: number) {
    setTimeout(() => {
      if (sessionRef.current === session && !session.closed) void detectPath(session);
    }, delay);
  }

  async function restartOffererIce(session: PeerSession) {
    if (session.closed || sessionRef.current !== session || session.role !== 'offerer') return;
    try {
      const offer = await session.pc.createOffer({ iceRestart: true });
      if (sessionRef.current !== session || session.closed) return;
      await session.pc.setLocalDescription(offer);
      if (sessionRef.current !== session || session.closed) return;
      // Candidatos da nova geração de ICE precisam esperar a nova answer.
      session.hasRemoteDescription = false;
      session.pendingCandidates = [];
      sendSignalRef.current({
        target: session.remoteUserId,
        type: 'offer',
        sessionId: session.sessionId,
        sdp: session.pc.localDescription?.sdp ?? offer.sdp ?? '',
      });
    } catch {
      scheduleRecovery(session, 1500);
    }
  }

  function attemptRecovery(session: PeerSession) {
    if (session.closed || sessionRef.current !== session) return;
    if (session.pc.connectionState === 'connected') return;
    if (session.recoveryAttempts >= 3) {
      markSessionFailed(session);
      return;
    }
    session.recoveryAttempts += 1;

    if (session.role === 'offerer') {
      setLocalPhaseForSession(session, 'reconnecting');
      void restartOffererIce(session).then(() => {
        if (!session.closed && sessionRef.current === session && session.pc.connectionState !== 'connected') {
          scheduleRecovery(session, 2500);
        }
      });
    } else {
      setRemotePhaseForSession(session, 'reconnecting');
      sendSignalRef.current({
        target: session.remoteUserId,
        type: 'restart-request',
        sessionId: session.sessionId,
      });
      scheduleRecovery(session, 3000);
    }
  }

  function scheduleRecovery(session: PeerSession, delay: number) {
    if (session.closed || session.recoveryTimer !== null) return;
    session.recoveryTimer = setTimeout(() => {
      session.recoveryTimer = null;
      if (session.closed || sessionRef.current !== session) return;
      if (session.pc.connectionState === 'connected') return;
      attemptRecovery(session);
    }, delay);
  }

  function handleConnectionStateChange(session: PeerSession) {
    if (session.closed || sessionRef.current !== session) return;
    const state = session.pc.connectionState;
    if (state === 'connected') {
      session.recoveryAttempts = 0;
      clearSessionRecoveryTimer(session);
      if (session.role === 'offerer') {
        setLocalPhaseForSession(session, 'connected');
        patchLocal({ error: null });
        const capture = localRef.current;
        if (capture && capture.sessionId === session.sessionId) broadcastMediaState(capture);
      } else {
        setRemotePhaseForSession(session, 'connected');
        patchRemote({ error: null });
      }
      schedulePathDetection(session, 350);
      schedulePathDetection(session, 1800);
    } else if (state === 'disconnected') {
      if (session.role === 'offerer') setLocalPhaseForSession(session, 'reconnecting');
      else setRemotePhaseForSession(session, 'reconnecting');
      scheduleRecovery(session, 2500);
    } else if (state === 'failed') {
      scheduleRecovery(session, 250);
    } else if (state === 'connecting') {
      if (session.role === 'offerer') setLocalPhaseForSession(session, 'connecting');
      else setRemotePhaseForSession(session, 'connecting');
    }
  }

  function createPcSession(
    role: 'offerer' | 'receiver',
    sessionId: string,
    remoteUserId: string,
    remoteStream: MediaStream | null,
  ): PeerSession {
    const pc = new RTCPeerConnection({ iceServers: appEnv.iceServers });
    const session: PeerSession = {
      pc,
      role,
      sessionId,
      remoteUserId,
      remoteStream,
      pendingCandidates: [],
      hasRemoteDescription: false,
      recoveryAttempts: 0,
      recoveryTimer: null,
      closed: false,
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || sessionRef.current !== session || session.closed) return;
      sendSignalRef.current({
        target: session.remoteUserId,
        type: 'ice',
        sessionId: session.sessionId,
        candidate: event.candidate.toJSON(),
      });
    };

    pc.ontrack = (event) => {
      if (sessionRef.current !== session || session.closed) return;
      if (!session.remoteStream) session.remoteStream = new MediaStream();
      if (!session.remoteStream.getTracks().includes(event.track)) {
        session.remoteStream.addTrack(event.track);
      }
      patchRemote({ active: true, stream: session.remoteStream });
    };

    pc.onconnectionstatechange = () => handleConnectionStateChange(session);

    return session;
  }

  async function flushCandidates(session: PeerSession) {
    const pending = session.pendingCandidates.splice(0);
    for (const candidate of pending) {
      try {
        await session.pc.addIceCandidate(candidate);
      } catch {
        // candidato inválido ou pertencente a outra geração da sessão
      }
    }
  }

  async function createOffererSession(capture: LocalCapture) {
    const previous = sessionRef.current;
    if (previous) {
      closeSessionInternal(previous, true);
    }

    const session = createPcSession('offerer', capture.sessionId, capture.remoteUserId, null);
    sessionRef.current = session;
    capture.outgoingStream.getTracks().forEach((track) => {
      session.pc.addTrack(track, capture.outgoingStream);
    });

    try {
      const offer = await session.pc.createOffer();
      if (sessionRef.current !== session || session.closed) return;
      await session.pc.setLocalDescription(offer);
      if (sessionRef.current !== session || session.closed) return;
      sendSignalRef.current({
        target: session.remoteUserId,
        type: 'offer',
        sessionId: session.sessionId,
        sdp: session.pc.localDescription?.sdp ?? offer.sdp ?? '',
      });
    } catch {
      markSessionFailed(session);
    }
  }

  function stopLocalShareInternal(notify: boolean, reason: 'user' | 'ended' | 'replaced' | 'peer-left' | 'unmount') {
    const capture = localRef.current;
    if (!capture) return;
    localRef.current = null;

    const session = sessionRef.current;
    if (session && session.role === 'offerer' && session.sessionId === capture.sessionId) {
      closeSessionInternal(session, notify && reason !== 'replaced');
    }

    cleanupCapture(capture);

    if (notify) {
      sendMediaStateRef.current({
        sharing: false,
        hasDisplayAudio: false,
        reason,
      });
    }

    if (mountedRef.current) {
      patchLocal({
        ...INITIAL_LOCAL,
        endedByBrowser: reason === 'ended',
        warning:
          reason === 'peer-left'
            ? 'A outra pessoa saiu da sala; o compartilhamento foi encerrado.'
            : reason === 'replaced'
              ? 'A outra pessoa começou a compartilhar a tela.'
              : null,
      });
    }
  }

  async function startScreenShare() {
    if (startingRef.current || localRef.current) return;
    startingRef.current = true;
    patchLocal({ phase: 'starting', error: null, warning: null, endedByBrowser: false });

    // Criado antes do seletor de tela, ainda dentro do gesto do clique.
    const prewarmedAudio = createPrewarmedAudioContext();
    const releasePrewarmedAudio = () => {
      if (!prewarmedAudio) return;
      try {
        void prewarmedAudio.close().catch(() => undefined);
      } catch {
        // contexto já fechado
      }
    };

    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        releasePrewarmedAudio();
        patchLocal({
          phase: 'idle',
          error:
            'Compartilhamento de tela não é suportado neste navegador ou dispositivo. Usem o modo “Vídeo sincronizado” ou “Escolher link”.',
        });
        return;
      }
      const targetId = otherIdRef.current;
      if (!targetId) {
        releasePrewarmedAudio();
        patchLocal({
          phase: 'idle',
          error: 'A outra pessoa precisa estar na sala para você compartilhar a tela.',
        });
        return;
      }

      // Tenta vídeo+áudio e degrada para vídeo simples ou só vídeo quando o
      // navegador recusa os ajustes (Safari/Firefox não capturam áudio do sistema).
      let captured: DisplayCaptureResult;
      try {
        captured = await acquireDisplayStream();
      } catch (error) {
        releasePrewarmedAudio();
        if (mountedRef.current) patchLocal({ ...INITIAL_LOCAL, error: mediaErrorMessage(error) });
        return;
      }
      const displayStream = captured.stream;

      const videoTrack = displayStream.getVideoTracks()[0];
      if (!videoTrack) {
        displayStream.getTracks().forEach((track) => track.stop());
        releasePrewarmedAudio();
        patchLocal({ phase: 'idle', error: 'Nenhuma tela foi selecionada.' });
        return;
      }

      if (remoteActiveRef.current) {
        displayStream.getTracks().forEach((track) => track.stop());
        releasePrewarmedAudio();
        patchLocal({
          phase: 'idle',
          error: 'A outra pessoa já está compartilhando a tela. Pare o compartilhamento dela antes de iniciar o seu.',
        });
        return;
      }

      let mixer: ScreenAudioMixer | null = null;
      const warnings: string[] = [];
      if (captured.audioUnavailable) {
        warnings.push(
          'Este navegador não permitiu incluir o áudio da tela; a tela será transmitida sem o áudio do sistema. O microfone continua disponível na barra de voz.',
        );
      }
      try {
        mixer = new ScreenAudioMixer(displayStream, prewarmedAudio ?? undefined);
      } catch {
        releasePrewarmedAudio();
        mixer = null;
        warnings.push(
          'Não foi possível preparar o áudio da tela neste navegador. A tela será compartilhada sem o áudio do sistema.',
        );
      }
      const warning = warnings.length > 0 ? warnings.join(' ') : null;

      const outgoingStream = mixer ? mixer.stream : new MediaStream(displayStream.getVideoTracks());
      const capture: LocalCapture = {
        mixer,
        displayStream,
        outgoingStream,
        sessionId: createId(),
        remoteUserId: targetId,
        onVideoEnded: null,
      };

      capture.onVideoEnded = () => {
        if (localRef.current === capture) stopLocalShareInternal(true, 'ended');
      };
      videoTrack.addEventListener('ended', capture.onVideoEnded);

      localRef.current = capture;
      patchLocal({
        active: true,
        phase: 'connecting',
        previewStream: displayStream,
        path: null,
        hasDisplayAudio: mixer?.hasDisplayAudio ?? displayStream.getAudioTracks().length > 0,
        error: null,
        warning,
        endedByBrowser: false,
      });

      await createOffererSession(capture);
      if (localRef.current === capture) broadcastMediaState(capture);
    } catch (error) {
      const currentCapture = localRef.current;
      if (currentCapture) {
        // A captura foi criada, mas a oferta falhou.
        localRef.current = null;
        const session = sessionRef.current;
        if (session && session.role === 'offerer' && session.sessionId === currentCapture.sessionId) {
          closeSessionInternal(session, false);
        }
        cleanupCapture(currentCapture);
        if (mountedRef.current) patchLocal({ ...INITIAL_LOCAL, error: localFailureMessage() });
      } else {
        releasePrewarmedAudio();
        if (mountedRef.current) patchLocal({ ...INITIAL_LOCAL, error: mediaErrorMessage(error) });
      }
    } finally {
      startingRef.current = false;
    }
  }

  function stopScreenShare() {
    stopLocalShareInternal(true, 'user');
  }

  async function retryLocalShare() {
    const capture = localRef.current;
    const targetId = otherIdRef.current;
    if (!capture || !targetId) return;
    capture.sessionId = createId();
    capture.remoteUserId = targetId;
    patchLocal({ phase: 'connecting', error: null, path: null });
    await createOffererSession(capture);
    if (localRef.current === capture) broadcastMediaState(capture);
  }

  async function handleOffer(payload: Extract<SignalPayload, { type: 'offer' }>, senderId: string) {
    const local = localRef.current;
    if (local) {
      // Ambos começaram a compartilhar ao mesmo tempo: o menor id vence.
      if (selfId < senderId) return;
      stopLocalShareInternal(false, 'replaced');
    }

    let session = sessionRef.current;
    const canReuse =
      session &&
      !session.closed &&
      session.role === 'receiver' &&
      session.sessionId === payload.sessionId &&
      session.remoteUserId === senderId;

    if (!canReuse) {
      if (session) closeSessionInternal(session, false);
      const remoteStream = new MediaStream();
      session = createPcSession('receiver', payload.sessionId, senderId, remoteStream);
      sessionRef.current = session;
      remoteActiveRef.current = true;
      patchRemote({
        active: true,
        phase: 'connecting',
        stream: remoteStream,
        path: null,
        error: null,
      });
    } else if (session) {
      clearSessionRecoveryTimer(session);
      remoteActiveRef.current = true;
      patchRemote({ active: true, phase: 'connecting', error: null });
    }
    if (!session) return;

    const early = earlyCandidatesRef.current.get(payload.sessionId);
    if (early) {
      earlyCandidatesRef.current.delete(payload.sessionId);
      session.pendingCandidates.push(...early);
    }

    try {
      await session.pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
      if (sessionRef.current !== session) return;
      session.hasRemoteDescription = true;
      session.recoveryAttempts = 0;
      await flushCandidates(session);
      const answer = await session.pc.createAnswer();
      if (sessionRef.current !== session) return;
      await session.pc.setLocalDescription(answer);
      if (sessionRef.current !== session) return;
      sendSignalRef.current({
        target: senderId,
        type: 'answer',
        sessionId: payload.sessionId,
        sdp: session.pc.localDescription?.sdp ?? answer.sdp ?? '',
      });
      if (session.pc.connectionState === 'connected') {
        patchRemote({ active: true, phase: 'connected' });
      }
    } catch {
      if (sessionRef.current === session) {
        patchRemote({ active: true, phase: 'failed', error: remoteFailureMessage() });
      }
    }
  }

  async function handleAnswer(payload: Extract<SignalPayload, { type: 'answer' }>) {
    const session = sessionRef.current;
    if (!session || session.closed || session.role !== 'offerer') return;
    if (session.sessionId !== payload.sessionId) return;
    if (session.pc.signalingState !== 'have-local-offer') return;
    try {
      await session.pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
      session.hasRemoteDescription = true;
      await flushCandidates(session);
    } catch {
      scheduleRecovery(session, 500);
    }
  }

  async function handleIce(payload: Extract<SignalPayload, { type: 'ice' }>) {
    const candidate = payload.candidate;
    if (!candidate) return;
    const session = sessionRef.current;
    if (!session || session.closed || session.sessionId !== payload.sessionId) {
      const list = earlyCandidatesRef.current.get(payload.sessionId) ?? [];
      list.push(candidate);
      if (list.length > 40) list.splice(0, list.length - 40);
      earlyCandidatesRef.current.set(payload.sessionId, list);
      while (earlyCandidatesRef.current.size > 12) {
        const oldest = earlyCandidatesRef.current.keys().next().value;
        if (oldest === undefined) break;
        earlyCandidatesRef.current.delete(oldest);
      }
      return;
    }
    if (!session.hasRemoteDescription) {
      session.pendingCandidates.push(candidate);
      return;
    }
    try {
      await session.pc.addIceCandidate(candidate);
    } catch {
      // candidato duplicado ou fora de ordem: o ICE ignora com segurança
    }
  }

  function handleBye(payload: Extract<SignalPayload, { type: 'bye' }>, senderId: string) {
    const session = sessionRef.current;
    if (!session || session.sessionId !== payload.sessionId) return;
    if (session.role === 'receiver' && session.remoteUserId === senderId) {
      closeSessionInternal(session, false);
      resetRemoteState();
    }
  }

  function handleRestartRequest(payload: Extract<SignalPayload, { type: 'restart-request' }>, senderId: string) {
    const session = sessionRef.current;
    if (!session || session.closed || session.role !== 'offerer') return;
    if (session.sessionId !== payload.sessionId || session.remoteUserId !== senderId) return;
    session.recoveryAttempts = 0;
    clearSessionRecoveryTimer(session);
    setLocalPhaseForSession(session, 'reconnecting');
    void restartOffererIce(session).then(() => {
      if (!session.closed && sessionRef.current === session && session.pc.connectionState !== 'connected') {
        scheduleRecovery(session, 2500);
      }
    });
  }

  function handleMediaState(payload: MediaStatePayload, senderId: string) {
    if (payload.sharing) {
      remoteActiveRef.current = true;
      patchRemote((prev) => ({
        active: true,
        phase: prev.active && prev.stream ? prev.phase : 'connecting',
        hasDisplayAudio: Boolean(payload.hasDisplayAudio),
        error: prev.stream ? prev.error : null,
      }));
      return;
    }

    const session = sessionRef.current;
    if (session && session.role === 'receiver' && session.remoteUserId === senderId) {
      closeSessionInternal(session, false);
    }
    resetRemoteState();
  }

  function handleSignalEvent(payload: SignalPayload, senderId: string) {
    if (payload.target !== selfId) return;
    // A fila preserva a ordem de chegada entre ofertas, respostas, ICE e media-state.
    queueRef.current = queueRef.current
      .then(async () => {
        if (!mountedRef.current) return;
        switch (payload.type) {
          case 'offer':
            await handleOffer(payload, senderId);
            break;
          case 'answer':
            await handleAnswer(payload);
            break;
          case 'ice':
            await handleIce(payload);
            break;
          case 'bye':
            handleBye(payload, senderId);
            break;
          case 'restart-request':
            handleRestartRequest(payload, senderId);
            break;
        }
      })
      .catch(() => undefined);
  }

  function handleMediaStateEvent(payload: MediaStatePayload, senderId: string) {
    queueRef.current = queueRef.current
      .then(() => {
        if (!mountedRef.current) return;
        handleMediaState(payload, senderId);
      })
      .catch(() => undefined);
  }

  /** Pedido do receptor para o emissor refazer a negociação (ex.: após falha). */
  function requestReconnect() {
    const session = sessionRef.current;
    if (!session || session.closed || session.role !== 'receiver') return;
    session.recoveryAttempts = 0;
    clearSessionRecoveryTimer(session);
    patchRemote({ active: true, phase: 'reconnecting', error: null });
    sendSignalRef.current({
      target: session.remoteUserId,
      type: 'restart-request',
      sessionId: session.sessionId,
    });
    scheduleRecovery(session, 3500);
  }

  function handlePeerLeft() {
    if (localRef.current) stopLocalShareInternal(false, 'peer-left');
    const session = sessionRef.current;
    if (session && session.role === 'receiver') {
      closeSessionInternal(session, false);
    }
    if (remoteActiveRef.current) resetRemoteState();
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const capture = localRef.current;
      localRef.current = null;
      if (capture) cleanupCapture(capture);
      const session = sessionRef.current;
      sessionRef.current = null;
      if (session) closeSessionInternal(session, false);
      earlyCandidatesRef.current.clear();
    };
  }, []);

  return {
    localShare,
    remoteShare,
    startScreenShare,
    stopScreenShare,
    retryLocalShare,
    requestReconnect,
    handleSignalEvent,
    handleMediaStateEvent,
    handlePeerLeft,
  };
}
