/**
 * Canal de voz bidirecional dedicado (separado da conexão de vídeo/tela).
 *
 * Cada participante gerencia sua própria RTCPeerConnection apenas para áudio.
 * O microfone é acessado somente quando a pessoa ativa o botão de voz, e a
 * faixa de áudio viaja em uma conexão WebRTC própria — nunca misturada com o
 * áudio da tela (que fica no ScreenAudioMixer de usePeerMedia).
 *
 * Sinalização: eventos 'voice-signal' (offer/answer/ice/bye) via Realtime.
 * Estado: evento 'voice-state' (active/muted) para a barra de voz do outro.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SignalPayload } from '../lib/events';
import { mediaErrorMessage } from '../lib/errors';
import { appEnv } from '../lib/env';

export interface VoiceState {
  /** Microfone local está ativo (permissão concedida e faixa enviando). */
  active: boolean;
  /** Microfone local está silenciado. */
  muted: boolean;
  /** Está tentando ativar (aguardando permissão/negociação). */
  busy: boolean;
  /** Erro ao tentar ativar o microfone. */
  error: string | null;
  /** O outro participante tem microfone ativo. */
  remoteActive: boolean;
  /** O outro participante está com microfone silenciado. */
  remoteMuted: boolean;
}

export interface VoiceControls extends VoiceState {
  toggle: () => void;
  start: () => Promise<void>;
  stop: () => void;
  handleSignal: (payload: SignalPayload, senderId: string) => void;
}

interface VoiceOptions {
  selfId: string;
  otherUserId: string | null;
  sendVoiceSignal: (signal: SignalPayload) => void;
  sendVoiceState: (payload: { active: boolean; muted: boolean }) => void;
}

export function useVoiceChat({ selfId, otherUserId, sendVoiceSignal, sendVoiceState }: VoiceOptions): VoiceControls {
  const [state, setState] = useState<VoiceState>({
    active: false,
    muted: false,
    busy: false,
    error: null,
    remoteActive: false,
    remoteMuted: false,
  });

  const mountedRef = useRef(true);
  const otherIdRef = useRef<string | null>(otherUserId);
  const sendSignalRef = useRef(sendVoiceSignal);
  const sendStateRef = useRef(sendVoiceState);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const micTrackRef = useRef<MediaStreamTrack | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const earlyCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const offererRef = useRef(false);
  const busyRef = useRef(false);

  sendSignalRef.current = sendVoiceSignal;
  sendStateRef.current = sendVoiceState;
  otherIdRef.current = otherUserId;

  function patch(patch: Partial<VoiceState>) {
    if (!mountedRef.current) return;
    setState((prev) => ({ ...prev, ...patch }));
  }

  /** Limpa todo o estado de conexão para permitir reativação limpa depois. */
  function resetConnectionState() {
    pcRef.current = null;
    micTrackRef.current = null;
    micStreamRef.current = null;
    sessionIdRef.current = null;
    offererRef.current = false;
    earlyCandidatesRef.current.clear();
  }

  function createPc(): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: appEnv.iceServers });

    pc.onicecandidate = (event) => {
      if (!event.candidate || !mountedRef.current) return;
      const sessionId = sessionIdRef.current;
      if (!sessionId) return;
      sendSignalRef.current({
        target: otherIdRef.current ?? '',
        type: 'ice',
        sessionId,
        candidate: event.candidate.toJSON(),
      });
    };

    pc.ontrack = (event) => {
      if (!mountedRef.current) return;
      const track = event.track;
      if (track.kind !== 'audio') return;
      // Toca o áudio remoto em um elemento <audio> oculto.
      let audioEl = document.getElementById('nj-voice-remote-audio') as HTMLAudioElement | null;
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.id = 'nj-voice-remote-audio';
        audioEl.autoplay = true;
        audioEl.muted = false;
        audioEl.style.display = 'none';
        document.body.appendChild(audioEl);
      }
      if (!audioEl.srcObject) {
        audioEl.srcObject = new MediaStream();
      }
      const stream = audioEl.srcObject as MediaStream;
      if (!stream.getTracks().includes(track)) {
        stream.addTrack(track);
      }
      // Chamamos play() explicitamente pois autoplay sozinho nem sempre funciona
      // em elementos criados dinamicamente.
      void audioEl.play().catch(() => {
        // Autoplay pode ser bloqueado até uma interação do usuário.
      });
      patch({ remoteActive: true, remoteMuted: false });
    };

    pc.onconnectionstatechange = () => {
      if (!mountedRef.current) return;
      if (pc.connectionState === 'failed') {
        patch({ error: 'Não foi possível estabelecer a conexão de voz. Tente novamente.' });
      }
    };

    return pc;
  }

  function closePc() {
    const pc = pcRef.current;
    if (!pc) return;
    pcRef.current = null;
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    try {
      pc.close();
    } catch {
      // já fechada
    }
    const audioEl = document.getElementById('nj-voice-remote-audio') as HTMLAudioElement | null;
    if (audioEl) {
      try {
        (audioEl.srcObject as MediaStream)?.getTracks().forEach((track) => track.stop());
        audioEl.srcObject = null;
        audioEl.remove();
      } catch {
        // já removido
      }
    }
    patch({ remoteActive: false, remoteMuted: false });
  }

  function stopMic() {
    const track = micTrackRef.current;
    if (track) {
      try {
        track.stop();
      } catch {
        // já parada
      }
      micTrackRef.current = null;
    }
    const stream = micStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // já parada
        }
      });
      micStreamRef.current = null;
    }
  }

  async function startMic() {
    if (busyRef.current) return;
    busyRef.current = true;
    patch({ busy: true, error: null });

    // Garante que não há conexão anterior sobrando antes de criar uma nova.
    closePc();
    stopMic();
    resetConnectionState();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      if (!track) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error('Nenhuma faixa de áudio do microfone foi capturada.');
      }
      micTrackRef.current = track;

      const pc = createPc();
      pcRef.current = pc;
      sessionIdRef.current = crypto.randomUUID();
      offererRef.current = true;

      pc.addTrack(track, stream);

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (!mountedRef.current) return;
        sendSignalRef.current({
          target: otherIdRef.current ?? '',
          type: 'offer',
          sessionId: sessionIdRef.current,
          sdp: pc.localDescription?.sdp ?? offer.sdp ?? '',
        });
      } catch {
        closePc();
        stopMic();
        resetConnectionState();
        patch({ error: 'Não foi possível iniciar a conexão de voz. Tente novamente.' });
        return;
      }

      patch({ active: true, muted: false, busy: false, error: null });
      void sendStateRef.current({ active: true, muted: false });
    } catch (error) {
      busyRef.current = false;
      resetConnectionState();
      patch({
        busy: false,
        error: mediaErrorMessage(error),
      });
    }
  }

  async function toggle() {
    if (state.active) {
      stop();
    } else {
      await startMic();
    }
  }

  function stop() {
    // Avisa o outro lado para encerrar a conexão de voz também.
    if (pcRef.current && sessionIdRef.current && otherIdRef.current) {
      void sendSignalRef.current({
        target: otherIdRef.current,
        type: 'bye',
        sessionId: sessionIdRef.current,
      });
    }
    closePc();
    stopMic();
    resetConnectionState();
    busyRef.current = false;
    patch({ active: false, muted: false, busy: false, error: null });
    void sendStateRef.current({ active: false, muted: false });
  }

  // Sinalização recebida (offer/answer/ice/bye) do outro participante.
  const handleSignal = useCallback(
    (payload: SignalPayload, senderId: string) => {
      if (!mountedRef.current) return;
      if (payload.target !== selfId) return;
      if (otherIdRef.current && senderId !== otherIdRef.current) return;

      switch (payload.type) {
        case 'offer': {
          // ── Conflito: ambos ligaram ao mesmo tempo ──
          // O menor id vence e desliga a conexão própria para aceitar a do outro.
          if (offererRef.current && pcRef.current) {
            if (selfId < senderId) {
              // Somos o menor id: paramos nossa conexão e aceitamos a do outro.
              closePc();
              resetConnectionState();
            } else {
              // Somos o maior id: ignoramos o offer do outro.
              return;
            }
          }

          const pc = createPc();
          pcRef.current = pc;
          sessionIdRef.current = payload.sessionId;
          offererRef.current = false;

          const early = earlyCandidatesRef.current.get(payload.sessionId);
          if (early) {
            earlyCandidatesRef.current.delete(payload.sessionId);
            for (const c of early) {
              try {
                pc.addIceCandidate(c);
              } catch {
                // ignore
              }
            }
          }

          (async () => {
            try {
              await pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
              if (!mountedRef.current) return;
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (!mountedRef.current) return;
              sendSignalRef.current({
                target: senderId,
                type: 'answer',
                sessionId: payload.sessionId,
                sdp: pc.localDescription?.sdp ?? answer.sdp ?? '',
              });
            } catch {
              closePc();
              resetConnectionState();
              patch({ error: 'Não foi possível aceitar a chamada de voz.' });
            }
          })();
          break;
        }
        case 'answer': {
          const pc = pcRef.current;
          if (!pc || pc.signalingState !== 'have-local-offer') return;
          if (sessionIdRef.current !== payload.sessionId) return;
          (async () => {
            try {
              await pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
            } catch {
              // não implementamos recuperação automática de voz
            }
          })();
          break;
        }
        case 'ice': {
          const candidate = payload.candidate;
          if (!candidate) return;
          const pc = pcRef.current;
          const targetSessionId = payload.sessionId ?? sessionIdRef.current;
          if (!pc) {
            const list = earlyCandidatesRef.current.get(targetSessionId) ?? [];
            list.push(candidate);
            if (list.length > 40) list.splice(0, list.length - 40);
            earlyCandidatesRef.current.set(targetSessionId, list);
            return;
          }
          if (!sessionIdRef.current || targetSessionId !== sessionIdRef.current) {
            // Ainda não temos uma sessão associada; guarda para depois.
            const list = earlyCandidatesRef.current.get(targetSessionId) ?? [];
            list.push(candidate);
            earlyCandidatesRef.current.set(targetSessionId, list);
            return;
          }
          try {
            pc.addIceCandidate(candidate);
          } catch {
            // ignore duplicado/fora de ordem
          }
          break;
        }
        case 'bye': {
          if (sessionIdRef.current && payload.sessionId !== sessionIdRef.current) return;
          stop();
          break;
        }
        case 'restart-request':
          // Voz não usa restart-request; ignorado.
          break;
      }
    },
    [selfId],
  );

  // Limpa ao desmontar ou quando o outro sai da sala.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stop();
      closePc();
      resetConnectionState();
    };
  }, []);

  useEffect(() => {
    // Quando o outro sai, encerra a conexão de voz.
    if (!otherUserId) {
      if (state.active || pcRef.current) {
        stop();
      }
    }
  }, [otherUserId, state.active]);

  return {
    ...state,
    toggle,
    start: startMic,
    stop,
    handleSignal,
  };
}
