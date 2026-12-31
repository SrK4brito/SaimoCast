import { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Link2,
  LoaderCircle,
  Lock,
  LockOpen,
  Maximize,
  Mic,
  MicOff,
  Minimize,
  MonitorUp,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Tv,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MediaSelection } from '../types';
import type { RoomSession } from '../hooks/useRoomSession';
import {
  clampPosition,
  computeTargetPosition,
  planSyncCorrection,
} from '../lib/sync';
import { formatClock } from '../lib/format';
import { DirectPlayer } from './players/DirectPlayer';
import { YouTubePlayer } from './players/YouTubePlayer';
import { VimeoPlayer } from './players/VimeoPlayer';
import type { PlayerCallbacks, WatchAdapter } from './players/types';
import { useControlsVisibility } from '../hooks/useControlsVisibility';
import { mediaKey as buildMediaKey } from '../lib/queue';
import { QueuePanel } from './QueuePanel';

interface WatchModeProps {
  session: RoomSession;
  media: MediaSelection | null;
}

function readStoredNumber(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === '1';
  } catch {
    return fallback;
  }
}

function isAutoplayBlocked(error: unknown): boolean {
  return error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'AbortError');
}

function providerLabel(media: MediaSelection): string {
  if (media.provider === 'youtube') return 'YouTube · player oficial';
  if (media.provider === 'vimeo') return 'Vimeo · player oficial';
  return 'Mídia direta';
}

export function WatchMode({ session, media }: WatchModeProps) {
  const mediaKey = buildMediaKey(media);

  const [playerNonce, setPlayerNonce] = useState(0);
  const [ready, setReady] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(false);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [volume, setVolume] = useState(() => Math.min(1, Math.max(0, readStoredNumber('saimocast:volume', 0.85))));
  const [muted, setMuted] = useState(() => readStoredBoolean('saimocast:muted', false));
  const [blocked, setBlocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenAvailable, setFullscreenAvailable] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const {
    visible: watchControlsVisible,
    locked: watchControlsLocked,
    lockVisible: watchLockVisible,
    show: showWatchControls,
    toggleLock: toggleWatchLock,
  } = useControlsVisibility(3000, 2000);

  const stageRef = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<WatchAdapter | null>(null);
  const ignorePlayPauseUntilRef = useRef(0);
  const ignoreSeekUntilRef = useRef(0);
  const lastSeekAtRef = useRef(0);
  const lastAppliedSyncKeyRef = useRef<string | null>(null);
  const lastAppliedRequestKeyRef = useRef<string | null>(null);
  const scrubbingRef = useRef<number | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  const otherOnline = Boolean(session.otherUser);

  // Reinicia o estado sempre que a mídia ou o player muda.
  useEffect(() => {
    adapterRef.current = null;
    setReady(false);
    setPlayerError(null);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setBuffering(Boolean(mediaKey));
    setScrubValue(null);
    scrubbingRef.current = null;
    setIsScrubbing(false);
    setBlocked(false);
    ignorePlayPauseUntilRef.current = 0;
    ignoreSeekUntilRef.current = 0;
    lastSeekAtRef.current = 0;
    lastAppliedSyncKeyRef.current = null;
    lastAppliedRequestKeyRef.current = null;
  }, [mediaKey, playerNonce]);

  useEffect(() => {
    try {
      window.localStorage.setItem('saimocast:volume', String(volume));
      window.localStorage.setItem('saimocast:muted', muted ? '1' : '0');
    } catch {
      // sem armazenamento local
    }
  }, [volume, muted]);

  useEffect(() => {
    setFullscreenAvailable(Boolean(document.fullscreenEnabled));
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (ready) adapterRef.current?.setVolume(volume, muted);
  }, [ready, volume, muted]);

  // Quando o player fica pronto, pede o estado atual ao outro participante.
  useEffect(() => {
    if (!ready || !media || !otherOnline) return;
    session.requestSyncState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mediaKey, otherOnline]);

  async function applyRemoteSync(adapter: WatchAdapter, sync: NonNullable<RoomSession['incomingSync']>) {
    const now = Date.now();
    const payload = sync.payload;
    const clockOffsetMs = session.getClockOffsetMs(sync.senderId);
    const target = computeTargetPosition({
      action: payload.action,
      position: payload.position,
      playing: payload.playing,
      referenceTime: payload.referenceTime,
      now,
      clockOffsetMs,
    });
    const plan = planSyncCorrection({
      action: payload.action,
      localPosition: adapter.getPosition(),
      localPlaying: !adapter.isPaused(),
      targetPosition: target.position,
      targetPlaying: payload.playing,
      now,
      lastSeekAt: lastSeekAtRef.current,
    });

    // O "tick" é um batimento do líder enquanto ele está tocando. Se, mesmo
    // assim, o player local continuar pausado (por exemplo, o navegador
    // bloqueou o autoplay ou um buffer travou), tentamos retomar com cuidado:
    // só depois da janela de ignorar eventos locais e sem alternar
    // play/pause por causa de pequenos desvios.
    const localPaused = adapter.isPaused();
    const outsideLocalWindow = now >= ignorePlayPauseUntilRef.current;
    const tickNeedsPlay =
      payload.action === 'tick' && payload.playing && localPaused && outsideLocalWindow;
    const tickNeedsPause =
      payload.action === 'tick' && !payload.playing && !localPaused && outsideLocalWindow;

    if (plan.shouldPause || tickNeedsPause) {
      ignorePlayPauseUntilRef.current = now + 1400;
      adapter.pause();
      setPlaying(false);
    }
    if (plan.shouldSeek) {
      ignoreSeekUntilRef.current = now + 2200;
      lastSeekAtRef.current = now;
      adapter.seek(plan.targetPosition);
      setCurrentTime(plan.targetPosition);
    }
    if (plan.shouldPlay || tickNeedsPlay) {
      ignorePlayPauseUntilRef.current = now + 1400;
      setBlocked(false);
      try {
        const result = adapter.play();
        if (result && typeof (result as Promise<void>).catch === 'function') {
          void (result as Promise<void>).catch((error: unknown) => {
            if (isAutoplayBlocked(error)) setBlocked(true);
          });
        }
      } catch (error) {
        if (isAutoplayBlocked(error)) setBlocked(true);
      }
    }
  }

  // Aplica comandos remotos recebidos.
  useEffect(() => {
    const incoming = session.incomingSync;
    const adapter = adapterRef.current;
    if (!ready || !incoming || !adapter) return;
    if (lastAppliedSyncKeyRef.current === incoming.key) return;
    lastAppliedSyncKeyRef.current = incoming.key;
    void applyRemoteSync(adapter, incoming);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.incomingSync, ready]);

  // Responde a pedidos de estado com a posição atual do player.
  useEffect(() => {
    const request = session.syncRequest;
    const adapter = adapterRef.current;
    if (!ready || !request || !adapter) return;
    if (lastAppliedRequestKeyRef.current === request.key) return;
    lastAppliedRequestKeyRef.current = request.key;
    session.sendSync({
      action: 'state',
      position: adapter.getPosition(),
      referenceTime: Date.now(),
      playing: !adapter.isPaused(),
    });
    session.clearSyncRequest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.syncRequest, ready]);

  // Inicia automaticamente o próximo vídeo da fila. Apenas o líder de
  // sincronização toca e envia o comando; o outro lado acompanha pelo sync.
  useEffect(() => {
    if (!ready || !media) return;
    const adapter = adapterRef.current;
    if (!adapter) return;
    if (!session.consumeAutoPlay(mediaKey)) return;
    if (!session.isSyncLeader) return;
    const now = Date.now();
    ignorePlayPauseUntilRef.current = now + 1500;
    setBlocked(false);
    try {
      const result = adapter.play();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        void (result as Promise<void>).catch((error: unknown) => {
          if (isAutoplayBlocked(error)) setBlocked(true);
        });
      }
    } catch (error) {
      if (isAutoplayBlocked(error)) setBlocked(true);
    }
    session.sendSync({
      action: 'play',
      position: adapter.getPosition(),
      referenceTime: now,
      playing: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mediaKey, session.isSyncLeader]);

  // Batimento do líder: corrige desvios acumulados sem alternar play/pause.
  useEffect(() => {
    if (!ready || !playing || !otherOnline || !session.isSyncLeader) return;
    const timer = window.setInterval(() => {
      const adapter = adapterRef.current;
      if (!adapter || adapter.isPaused()) return;
      session.sendSync({
        action: 'tick',
        position: adapter.getPosition(),
        referenceTime: Date.now(),
        playing: true,
      });
    }, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, playing, otherOnline, session.isSyncLeader, mediaKey]);

  function handleReady(adapter: WatchAdapter) {
    adapterRef.current = adapter;
    setReady(true);
    setPlayerError(null);
    setBuffering(false);
    adapter.setVolume(volume, muted);
  }

  function clearPlayer(message: string) {
    adapterRef.current = null;
    setReady(false);
    setPlaying(false);
    setBuffering(false);
    setPlayerError(message);
  }

  function localTogglePlayback() {
    const adapter = adapterRef.current;
    if (!adapter || !ready || playerError) return;
    const now = Date.now();
    if (adapter.isPaused()) {
      ignorePlayPauseUntilRef.current = now + 1500;
      setBlocked(false);
      try {
        const result = adapter.play();
        if (result && typeof (result as Promise<void>).catch === 'function') {
          void (result as Promise<void>).catch((error: unknown) => {
            if (isAutoplayBlocked(error)) {
              setBlocked(true);
              setPlaying(false);
            }
          });
        }
      } catch (error) {
        if (isAutoplayBlocked(error)) setBlocked(true);
      }
      session.sendSync({ action: 'play', position: adapter.getPosition(), referenceTime: now, playing: true });
    } else {
      ignorePlayPauseUntilRef.current = now + 1500;
      adapter.pause();
      session.sendSync({ action: 'pause', position: adapter.getPosition(), referenceTime: now, playing: false });
    }
  }

  function localSeek(rawPosition: number) {
    const adapter = adapterRef.current;
    if (!adapter || !ready || playerError) return;
    const now = Date.now();
    const position = clampPosition(rawPosition, duration > 0 ? duration : undefined);
    ignoreSeekUntilRef.current = now + 2200;
    lastSeekAtRef.current = now;
    adapter.seek(position);
    setCurrentTime(position);
    session.sendSync({
      action: 'seek',
      position,
      referenceTime: now,
      playing: !adapter.isPaused(),
    });
  }

  function skipBy(seconds: number) {
    const adapter = adapterRef.current;
    if (!adapter || !ready) return;
    localSeek(adapter.getPosition() + seconds);
  }

  function beginScrub() {
    if (!ready || playerError || duration <= 0) return;
    const start = Math.min(currentTime, duration);
    scrubbingRef.current = start;
    setScrubValue(start);
    setIsScrubbing(true);
  }

  function changeScrub(value: number) {
    if (!ready || playerError || duration <= 0) return;
    scrubbingRef.current = value;
    setScrubValue(value);
    setIsScrubbing(true);
  }

  function commitScrub() {
    const value = scrubbingRef.current;
    if (value === null) return;
    scrubbingRef.current = null;
    setScrubValue(null);
    setIsScrubbing(false);
    localSeek(value);
  }

  async function toggleFullscreen() {
    if (!stageRef.current || !document.fullscreenEnabled) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current.requestFullscreen();
    } catch {
      // alguns navegadores bloqueiam tela cheia programática; o botão continua disponível
    }
  }

  const callbacks: PlayerCallbacks = {
    onReady: handleReady,
    onPlayState: (isPlaying, position) => {
      setPlaying(isPlaying);
      if (isPlaying) setBlocked(false);
      const now = Date.now();
      if (now >= ignorePlayPauseUntilRef.current && adapterRef.current) {
        const safePosition = Number.isFinite(position) ? position : adapterRef.current.getPosition();
        session.sendSync({
          action: isPlaying ? 'play' : 'pause',
          position: safePosition,
          referenceTime: now,
          playing: isPlaying,
        });
      }
    },
    onSeeked: (position) => {
      if (scrubbingRef.current !== null) return;
      setCurrentTime(position);
      const now = Date.now();
      if (now >= ignoreSeekUntilRef.current && adapterRef.current) {
        session.sendSync({
          action: 'seek',
          position,
          referenceTime: now,
          playing: !adapterRef.current.isPaused(),
        });
      }
    },
    onTimeUpdate: (position, nextDuration) => {
      if (scrubbingRef.current === null) setCurrentTime(position);
      if (Number.isFinite(nextDuration) && nextDuration > 0) setDuration(nextDuration);
    },
    onDuration: (nextDuration) => {
      if (Number.isFinite(nextDuration) && nextDuration > 0) setDuration(nextDuration);
    },
    onBuffering: (isBuffering) => setBuffering(isBuffering),
    onEnded: (position) => {
      setPlaying(false);
      setCurrentTime(position);
      // Se houver próximo vídeo na fila, avança automaticamente (sem pausar o
      // vídeo novo com um comando de pausa atrasado).
      if (session.handleVideoEnded(mediaKey)) return;
      const now = Date.now();
      if (now >= ignorePlayPauseUntilRef.current) {
        ignorePlayPauseUntilRef.current = now + 600;
        session.sendSync({ action: 'pause', position, referenceTime: now, playing: false });
      }
    },
    onError: clearPlayer,
    onSurfaceClick: localTogglePlayback,
  };

  if (!media) {
    return (
      <div className="watch-mode">
        <section className="panel empty-state" aria-labelledby="watch-empty-title">
          <div className="empty-icon" aria-hidden="true">
            <Tv size={28} />
          </div>
          <h2 id="watch-empty-title">Escolham algo para assistir</h2>
          <p>
            Cada pessoa reproduz o vídeo no próprio dispositivo. Vocês podem usar um link direto de mídia
            autorizada, um vídeo do YouTube ou do Vimeo, ou compartilhar a tela. Também dá para montar uma fila
            de vídeos e assistir em sequência.
          </p>
          <div className="button-row button-row--center">
            <button type="button" className="btn btn--primary" onClick={() => session.changeMode('link')}>
              <Link2 size={18} aria-hidden="true" />
              Escolher um link
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => session.changeMode('screen')}>
              <MonitorUp size={18} aria-hidden="true" />
              Compartilhar tela
            </button>
          </div>
          <p className="hint-line">
            <ShieldCheck size={16} aria-hidden="true" />
            Todos precisam ter acesso legítimo à fonte escolhida. O SaimoCast não hospeda nem retransmite
            filmes ou séries.
          </p>
        </section>
        <QueuePanel session={session} />
      </div>
    );
  }

  const playerKey = `${mediaKey}|${playerNonce}`;
  const displayValue = scrubValue ?? Math.min(currentTime, duration > 0 ? duration : Number.MAX_SAFE_INTEGER);
  const timelineMax = duration > 0 ? duration : 0;
  const timelineValue = timelineMax > 0 ? Math.min(displayValue, timelineMax) : 0;
  const canControl = ready && !playerError;
  const effectiveVolume = muted ? 0 : volume;

  return (
    <section className="watch-mode" aria-label="Vídeo sincronizado">
      <div className="media-source">
        <div className="media-source__text">
          <span className="pill">{providerLabel(media)}</span>
          <h2 title={media.title}>{media.title}</h2>
        </div>
        {media.sharedByName && (
          <span className="media-source__by">Escolhido por {media.sharedByName}</span>
        )}
      </div>

      <div ref={stageRef} className={`watch-stage${isFullscreen ? ' is-fullscreen' : ''}`} onDoubleClick={toggleFullscreen} onClick={showWatchControls}>
        {watchLockVisible && isFullscreen && (
          <button
            type="button"
            className="icon-btn icon-btn--lock"
            onClick={() => void toggleWatchLock()}
            aria-label={watchControlsLocked ? 'Destrancar controles' : 'Trancar controles'}
            title={watchControlsLocked ? 'Destrancar controles' : 'Trancar controles'}
          >
            {watchControlsLocked ? <Lock size={20} aria-hidden="true" /> : <LockOpen size={20} aria-hidden="true" />}
          </button>
        )}
        <div className="player-frame">
          {!playerError && media.provider === 'direct' && (
            <DirectPlayer key={playerKey} media={media} callbacks={callbacks} />
          )}
          {!playerError && media.provider === 'youtube' && (
            <YouTubePlayer key={playerKey} media={media} callbacks={callbacks} />
          )}
          {!playerError && media.provider === 'vimeo' && (
            <VimeoPlayer key={playerKey} media={media} callbacks={callbacks} />
          )}

          {!playerError && !ready && (
            <div className="player-overlay" role="status" aria-live="polite">
              <LoaderCircle className="spin" size={26} aria-hidden="true" />
              <span>Carregando player…</span>
            </div>
          )}

          {!playerError && ready && buffering && (
            <div className="player-buffering" role="status" aria-label="Carregando conteúdo">
              <LoaderCircle className="spin" size={22} aria-hidden="true" />
            </div>
          )}

          {!playerError && ready && blocked && (
            <div className="player-overlay player-overlay--action">
              <p>O navegador bloqueou a reprodução automática.</p>
              <button type="button" className="btn btn--primary" onClick={localTogglePlayback}>
                <Play size={18} aria-hidden="true" />
                Ativar reprodução
              </button>
            </div>
          )}

          {playerError && (
            <div className="player-fallback" role="alert">
              <span className="pill pill--danger">Não foi possível reproduzir</span>
              <p>{playerError}</p>
              <div className="button-row button-row--center">
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => {
                    setPlayerError(null);
                    setPlayerNonce((value) => value + 1);
                  }}
                >
                  <RefreshCw size={17} aria-hidden="true" />
                  Tentar novamente
                </button>
                <a className="btn btn--ghost" href={media.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={17} aria-hidden="true" />
                  Abrir link original
                </a>
                <button type="button" className="btn btn--ghost" onClick={() => session.changeMode('screen')}>
                  <MonitorUp size={17} aria-hidden="true" />
                  Compartilhar tela
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="watch-controls" aria-label="Controles de reprodução sincronizada" style={{ display: isFullscreen ? ((!watchControlsLocked && watchControlsVisible) ? 'flex' : 'none') : 'flex' }}>
          <input
            type="range"
            className="timeline"
            min={0}
            max={timelineMax || 1}
            step={0.1}
            value={timelineValue}
            disabled={!canControl || timelineMax <= 0}
            aria-label="Posição do vídeo"
            aria-valuetext={`${formatClock(timelineValue)} de ${formatClock(timelineMax)}`}
            style={{ '--progress': `${timelineMax > 0 ? (timelineValue / timelineMax) * 100 : 0}%` } as React.CSSProperties}
            onPointerDown={beginScrub}
            onPointerUp={commitScrub}
            onPointerCancel={commitScrub}
            onBlur={() => {
              if (scrubbingRef.current !== null) commitScrub();
            }}
            onChange={(event) => changeScrub(Number(event.target.value))}
            onKeyUp={() => {
              if (scrubbingRef.current !== null) commitScrub();
            }}
          />

          <div className="controls-row">
            <div className="transport" role="group" aria-label="Reprodução">
              <button
                type="button"
                className="icon-btn"
                onClick={() => skipBy(-10)}
                disabled={!canControl}
                aria-label="Voltar 10 segundos"
                title="Voltar 10 segundos"
              >
                <RotateCcw size={20} aria-hidden="true" />
                <span className="icon-btn__badge">10</span>
              </button>
              <button
                type="button"
                className="play-btn"
                onClick={localTogglePlayback}
                disabled={!canControl}
                aria-label={playing ? 'Pausar' : 'Reproduzir'}
                title={playing ? 'Pausar (sincronizado)' : 'Reproduzir (sincronizado)'}
              >
                {playing ? (
                  <Pause size={24} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={24} fill="currentColor" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => skipBy(10)}
                disabled={!canControl}
                aria-label="Avançar 10 segundos"
                title="Avançar 10 segundos"
              >
                <RotateCw size={20} aria-hidden="true" />
                <span className="icon-btn__badge">10</span>
              </button>
            </div>

            <span className="time-label" aria-live="off">
              {formatClock(displayValue)}
              <span className="time-label__sep"> / </span>
              {timelineMax > 0 ? formatClock(timelineMax) : '--:--'}
            </span>

            <div className="controls-extra">
              <div className="volume-group">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    if (muted || volume === 0) {
                      if (volume === 0) setVolume(0.7);
                      setMuted(false);
                    } else {
                      setMuted(true);
                    }
                  }}
                  aria-label={muted || volume === 0 ? 'Reativar som' : 'Silenciar'}
                  aria-pressed={muted || volume === 0}
                  title={muted || volume === 0 ? 'Reativar som' : 'Silenciar'}
                >
                  {effectiveVolume === 0 ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
                </button>
                <input
                  type="range"
                  className="volume-slider"
                  min={0}
                  max={1}
                  step={0.05}
                  value={effectiveVolume}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setVolume(next);
                    if (next > 0) setMuted(false);
                    else setMuted(true);
                  }}
                  aria-label="Volume local"
                  aria-valuetext={`${Math.round(effectiveVolume * 100)}%`}
                  style={{ '--progress': `${effectiveVolume * 100}%` } as React.CSSProperties}
                />
              </div>

              {fullscreenAvailable && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                  title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                >
                  {isFullscreen ? <Minimize size={20} aria-hidden="true" /> : <Maximize size={20} aria-hidden="true" />}
                </button>
              )}
              <button
                type="button"
                className={`icon-btn ${session.voice.active && !session.voice.muted ? 'icon-btn--active' : ''}`}
                onClick={() => void session.voice.toggle()}
                disabled={session.voice.busy}
                aria-label={session.voice.muted ? 'Reativar microfone' : 'Ativar microfone'}
                aria-pressed={session.voice.active && !session.voice.muted}
                title={session.voice.error || (session.voice.muted ? 'Reativar microfone' : 'Ativar microfone')}
              >
                {session.voice.busy ? (
                  <LoaderCircle className="spin" size={18} aria-hidden="true" />
                ) : session.voice.active && !session.voice.muted ? (
                  <Mic size={18} aria-hidden="true" />
                ) : (
                  <MicOff size={18} aria-hidden="true" />
                )}
                {session.voice.busy ? 'Ativando microfone…' : ''}
              </button>
            </div>
          </div>
        </div>
        {isScrubbing && <span className="sr-only">Ajustando posição para {formatClock(timelineValue)}</span>}
      </div>

      <QueuePanel session={session} />

      <p className="watch-footnote">
        <ShieldCheck size={16} aria-hidden="true" />
        Play, pausa, avanço e retrocesso são sincronizados entre vocês. O volume é ajustado só no seu dispositivo.
        {!ready && !playerError ? ' Preparando o player…' : ''}
      </p>
    </section>
  );
}
