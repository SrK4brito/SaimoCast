import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  AlertTriangle,
  Info,
  Link2,
  Lock,
  LockOpen,
  LoaderCircle,
  Maximize,
  Mic,
  MicOff,
  Minimize,
  MonitorUp,
  Play,
  RefreshCw,
  ScreenShareOff,
  ShieldCheck,
  Tv,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type { RoomSession } from '../hooks/useRoomSession';
import type { ConnectionPath, LocalShareState, RemoteShareState, SharePhase } from '../hooks/usePeerMedia';
import { useControlsVisibility } from '../hooks/useControlsVisibility';
import { useFullscreen } from '../hooks/useFullscreen';

interface ScreenShareModeProps {
  session: RoomSession;
}

function readVolume(): number {
  try {
    const raw = window.localStorage.getItem('saimocast:screen-volume');
    const value = Number(raw ?? '0.9');
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.9;
  } catch {
    return 0.9;
  }
}

function readMuted(): boolean {
  try {
    return window.localStorage.getItem('saimocast:screen-muted') === '1';
  } catch {
    return false;
  }
}

function connectionLabel(phase: SharePhase, path: ConnectionPath): { text: string; tone: 'ok' | 'warn' | 'neutral' } {
  if (phase === 'connected') {
    if (path === 'relay') return { text: 'Conexão via relay (TURN)', tone: 'warn' };
    if (path === 'direct') return { text: 'Conexão direta (P2P)', tone: 'ok' };
    return { text: 'Mídia conectada', tone: 'ok' };
  }
  if (phase === 'reconnecting') return { text: 'Reconectando mídia…', tone: 'warn' };
  if (phase === 'failed') return { text: 'Falha na conexão de mídia', tone: 'warn' };
  if (phase === 'starting') return { text: 'Aguardando seleção de tela…', tone: 'neutral' };
  if (phase === 'connecting') return { text: 'Conectando mídia…', tone: 'neutral' };
  return { text: 'Sem transmissão', tone: 'neutral' };
}

function PhaseBadge({ phase, path, busy }: { phase: SharePhase; path: ConnectionPath; busy?: boolean }) {
  const label = connectionLabel(phase, path);
  return (
    <span className={`status-chip status-chip--${label.tone}`}>
      {busy || phase === 'connecting' || phase === 'reconnecting' || phase === 'starting' ? (
        <LoaderCircle className="spin" size={15} aria-hidden="true" />
      ) : label.tone === 'ok' ? (
        <Wifi size={15} aria-hidden="true" />
      ) : label.tone === 'warn' ? (
        <Info size={15} aria-hidden="true" />
      ) : (
        <Info size={15} aria-hidden="true" />
      )}
      {label.text}
    </span>
  );
}

function screenAudioSummary(hasAudio: boolean): string {
  return hasAudio ? 'Áudio da tela incluído' : 'Sem áudio da tela';
}

function LocalShareStage({
  session,
  localShare,
  partnerName,
  otherOnline,
}: {
  session: RoomSession;
  localShare: LocalShareState;
  partnerName: string;
  otherOnline: boolean;
}) {
  const previewRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const { peer } = session;

  const {
    locked: localControlsLocked,
    lockVisible: localLockVisible,
    show: showLocalControls,
    toggleLock: toggleLocalLock,
  } = useControlsVisibility(3000, 2000);

  const { isFullscreen: localIsFullscreen, available: localFullscreenAvailable, toggle: toggleLocalFullscreen } =
    useFullscreen(stageRef);

  useEffect(() => {
    const video = previewRef.current;
    if (!video) return;
    video.srcObject = localShare.previewStream;
    video.muted = true;
    if (localShare.previewStream) void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [localShare.previewStream]);

  const failed = localShare.phase === 'failed';

  return (
    <div className={`screen-stage${localIsFullscreen ? ' is-fullscreen' : ''}`} ref={stageRef} onClick={showLocalControls}>
      <div className="screen-head">
        <div>
          <span className="pill pill--accent">Você está compartilhando</span>
          <h2>Sua tela está sendo transmitida para {partnerName || 'a outra pessoa'}</h2>
        </div>
        <PhaseBadge phase={localShare.phase} path={localShare.path} />
      </div>

      <div className="player-frame player-frame--screen">
        <video
          ref={previewRef}
          className="player-media"
          muted
          playsInline
          autoPlay
          aria-label="Prévia local da sua tela (sem áudio)"
          onDoubleClick={() => void toggleLocalFullscreen()}
        />
        <span className="frame-badge">Prévia local · sem áudio</span>
        {localShare.phase === 'connecting' && (
          <div className="player-buffering" role="status" aria-label="Conectando mídia">
            <LoaderCircle className="spin" size={22} aria-hidden="true" />
          </div>
        )}
      </div>

      {localShare.error && (
        <div className="callout callout--danger" role="alert">
          <AlertTriangle size={19} aria-hidden="true" />
          <div>
            <p>{localShare.error}</p>
            {failed && (
              <div className="button-row button-row--tight">
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => void peer.retryLocalShare()}
                  disabled={!otherOnline}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  Tentar novamente
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {localShare.warning && !localShare.error && (
        <div className="callout callout--warning" role="status">
          <Info size={19} aria-hidden="true" />
          <p>{localShare.warning}</p>
        </div>
      )}

      <div className="status-chips" aria-label="Estado do compartilhamento">
        <span className="status-chip status-chip--neutral">
          <Volume2 size={15} aria-hidden="true" />
          {screenAudioSummary(localShare.hasDisplayAudio)}
        </span>
        {localShare.path === 'relay' && (
          <span className="status-chip status-chip--warn">
            <Info size={15} aria-hidden="true" />
            A mídia está passando por um servidor TURN (relay)
          </span>
        )}
      </div>

      {localLockVisible && localIsFullscreen && (
        <button
          type="button"
          className="icon-btn icon-btn--lock"
          onClick={() => void toggleLocalLock()}
          aria-label={localControlsLocked ? 'Destrancar controles' : 'Trancar controles'}
          title={localControlsLocked ? 'Destrancar controles' : 'Trancar controles'}
        >
          {localControlsLocked ? <Lock size={20} aria-hidden="true" /> : <LockOpen size={20} aria-hidden="true" />}
        </button>
      )}

      {!localControlsLocked && (
        <div className="button-row screen-actions">
          <button type="button" className="btn btn--secondary" onClick={() => peer.stopScreenShare()}>
            <ScreenShareOff size={18} aria-hidden="true" />
            Parar compartilhamento
          </button>
          {localFullscreenAvailable && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => void toggleLocalFullscreen()}
              aria-label={localIsFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
              title={localIsFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            >
              {localIsFullscreen ? <Minimize size={20} aria-hidden="true" /> : <Maximize size={20} aria-hidden="true" />}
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
      )}

      <p className="hint-line">
        <Info size={16} aria-hidden="true" />
        Sua prévia local fica muda para evitar eco. {partnerName || 'A outra pessoa'} ouve o áudio da tela e do
        microfone combinados em uma única faixa; o volume é ajustado do lado de lá.
      </p>
    </div>
  );
}

function RemoteShareStage({
  session,
  remoteShare,
  partnerName,
  realtimeConnected,
}: {
  session: RoomSession;
  remoteShare: RemoteShareState;
  partnerName: string;
  realtimeConnected: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [volume, setVolume] = useState(readVolume);
  const [muted, setMuted] = useState(readMuted);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const otherOnline = Boolean(session.otherUser);

  const {
    visible: remoteControlsVisible,
    locked: remoteControlsLocked,
    lockVisible: remoteLockVisible,
    show: showRemoteControls,
    toggleLock: toggleRemoteLock,
  } = useControlsVisibility(3000, 2000);

  const {
    isFullscreen: remoteIsFullscreen,
    available: remoteFullscreenAvailable,
    toggle: toggleRemoteFullscreen,
  } = useFullscreen(stageRef);

  useEffect(() => {
    try {
      window.localStorage.setItem('saimocast:screen-volume', String(volume));
      window.localStorage.setItem('saimocast:screen-muted', muted ? '1' : '0');
    } catch {
      // armazenamento indisponível
    }
  }, [volume, muted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.srcObject !== remoteShare.stream) {
      video.srcObject = remoteShare.stream;
    }
    video.volume = volume;
    video.muted = muted;
    if (remoteShare.stream) {
      void video
        .play()
        .then(() => setAudioBlocked(false))
        .catch((error: unknown) => {
          if (error instanceof Error && error.name === 'NotAllowedError') setAudioBlocked(true);
        });
    }
    return () => {
      video.srcObject = null;
    };
    // O volume é aplicado no efeito abaixo para não reiniciar o vídeo a cada ajuste.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteShare.stream, remoteShare.phase]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.volume = volume;
      video.muted = muted;
    }
    if (muted) setAudioBlocked(false);
  }, [volume, muted]);

  async function activateAudio() {
    const video = videoRef.current;
    if (!video) return;
    try {
      await video.play();
      setAudioBlocked(false);
    } catch {
      setAudioBlocked(true);
    }
  }

  const effectiveVolume = muted ? 0 : volume;
  const failed = remoteShare.phase === 'failed';

  return (
    <div className={`screen-stage${remoteIsFullscreen ? ' is-fullscreen' : ''}`} ref={stageRef} onClick={showRemoteControls}>
      <div className="screen-head">
        <div>
          <span className="pill pill--accent">{partnerName || 'A outra pessoa'} está compartilhando</span>
          <h2>Tela compartilhada ao vivo</h2>
        </div>
        <PhaseBadge phase={remoteShare.phase} path={remoteShare.path} />
      </div>

      <div className="player-frame player-frame--screen">
        <video
          ref={videoRef}
          className="player-media"
          playsInline
          autoPlay
          controls={false}
          aria-label={`Tela compartilhada por ${partnerName || 'outra pessoa'}`}
          onDoubleClick={() => void toggleRemoteFullscreen()}
        />

        {(remoteShare.phase === 'connecting' || remoteShare.phase === 'reconnecting' || !remoteShare.stream) &&
          !failed && (
          <div className="player-overlay" role="status" aria-live="polite">
            <LoaderCircle className="spin" size={26} aria-hidden="true" />
            <span>{remoteShare.phase === 'reconnecting' ? 'Reconectando mídia…' : 'Conectando mídia…'}</span>
          </div>
        )}

        {audioBlocked && remoteShare.stream && (
          <div className="player-overlay player-overlay--action">
            <p>O navegador aguarda um toque para liberar o som.</p>
            <button type="button" className="btn btn--primary" onClick={() => void activateAudio()}>
              <Volume2 size={18} aria-hidden="true" />
              Ativar som
            </button>
          </div>
        )}

        {failed && (
          <div className="player-fallback" role="alert">
            <span className="pill pill--danger">Falha na conexão de mídia</span>
            <p>{remoteShare.error ?? 'Não foi possível receber a transmissão.'}</p>
            <div className="button-row button-row--center">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => session.peer.requestReconnect()}
                disabled={!otherOnline}
              >
                <RefreshCw size={17} aria-hidden="true" />
                Tentar reconectar
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => session.changeMode('watch')}
              >
                <Tv size={17} aria-hidden="true" />
                Vídeo sincronizado
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => session.changeMode('link')}
              >
                <Link2 size={17} aria-hidden="true" />
                Escolher link
              </button>
            </div>
          </div>
        )}
      </div>

      {!realtimeConnected && (
        <div className="callout callout--warning" role="status">
          <Info size={19} aria-hidden="true" />
          <p>
            A sala está sem conexão com o servidor de presença. A mídia pode continuar se a conexão direta entre
            vocês estiver ativa.
          </p>
        </div>
      )}

      <div className="status-chips" aria-label="Estado do compartilhamento recebido">
        <span className="status-chip status-chip--neutral">
          <Volume2 size={15} aria-hidden="true" />
          {screenAudioSummary(remoteShare.hasDisplayAudio)}
        </span>
        {remoteShare.path === 'relay' && (
          <span className="status-chip status-chip--warn">
            <Info size={15} aria-hidden="true" />
            Conexão via relay (TURN): a rede não permitiu conexão direta
          </span>
        )}
        {remoteShare.path === 'direct' && (
          <span className="status-chip status-chip--ok">
            <ShieldCheck size={15} aria-hidden="true" />
            Conexão direta entre os dispositivos
          </span>
        )}
      </div>

      {remoteLockVisible && remoteIsFullscreen && (
        <button
          type="button"
          className="icon-btn icon-btn--lock"
          onClick={() => void toggleRemoteLock()}
          aria-label={remoteControlsLocked ? 'Destrancar controles' : 'Trancar controles'}
          title={remoteControlsLocked ? 'Destrancar controles' : 'Trancar controles'}
        >
          {remoteControlsLocked ? <Lock size={20} aria-hidden="true" /> : <LockOpen size={20} aria-hidden="true" />}
        </button>
      )}

      {!remoteControlsLocked && (
        <div className="screen-audio" aria-label="Controles de áudio recebido" style={{ display: remoteIsFullscreen ? (remoteControlsVisible ? 'flex' : 'none') : 'flex' }}>
          <button
            type="button"
            className="icon-btn icon-btn--bordered"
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
          >
            {effectiveVolume === 0 ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
          </button>
          {remoteFullscreenAvailable && (
            <button
              type="button"
              className="icon-btn icon-btn--bordered"
              onClick={() => void toggleRemoteFullscreen()}
              aria-label={remoteIsFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
              title={remoteIsFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            >
              {remoteIsFullscreen ? <Minimize size={20} aria-hidden="true" /> : <Maximize size={20} aria-hidden="true" />}
            </button>
          )}
          <button
            type="button"
            className={`icon-btn icon-btn--bordered ${session.voice.active && !session.voice.muted ? 'icon-btn--active' : ''}`}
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
          </button>
          <div className="volume-group volume-group--wide">
            <label className="volume-label" htmlFor="screen-receive-volume">
              Volume recebido
            </label>
            <input
              id="screen-receive-volume"
              type="range"
              className="volume-slider volume-slider--wide"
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
              aria-valuetext={`${Math.round(effectiveVolume * 100)}%`}
              style={{ '--progress': `${effectiveVolume * 100}%` } as CSSProperties}
            />
            <span className="volume-value">{Math.round(effectiveVolume * 100)}%</span>
          </div>
        </div>
      )}

      {!audioBlocked && remoteShare.stream && remoteShare.phase === 'connected' && !remoteIsFullscreen && (
        <p className="hint-line">
          <Volume2 size={16} aria-hidden="true" />
          Se o som não estiver saindo, toque no botão de volume acima ou em “Ativar som”. O volume é ajustado apenas
          no seu dispositivo.
        </p>
      )}
    </div>
  );
}

export function ScreenShareMode({ session }: ScreenShareModeProps) {
  const { peer, otherUser } = session;
  const { localShare, remoteShare } = peer;
  const partnerName = otherUser?.name ?? session.partnerName ?? '';
  const otherOnline = Boolean(otherUser);
  const supported =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  const realtimeConnected = session.realtimeStatus === 'connected';

  const localActive = localShare.active;
  const remoteActive = remoteShare.active && !localActive;

  return (
    <section className="screen-mode" aria-label="Compartilhar tela">
      {localActive && (
        <LocalShareStage
          session={session}
          localShare={localShare}
          partnerName={partnerName}
          otherOnline={otherOnline}
        />
      )}

      {remoteActive && (
        <RemoteShareStage
          session={session}
          remoteShare={remoteShare}
          partnerName={partnerName}
          realtimeConnected={realtimeConnected}
        />
      )}

      {!localActive && !remoteActive && (
        <div className="panel empty-state screen-empty">
          <div className="empty-icon" aria-hidden="true">
            <MonitorUp size={28} />
          </div>
          <h2>Compartilhar a tela</h2>
          <p>
            Escolha uma aba, janela ou tela inteira para transmitir ao vivo para{' '}
            {partnerName || 'a outra pessoa'}. A mídia vai preferencialmente direto entre os dispositivos; se a
            rede bloquear a conexão direta, um servidor TURN configurado entra como fallback.
          </p>

          {!supported && (
            <div className="callout callout--warning" role="alert">
              <AlertTriangle size={19} aria-hidden="true" />
              <div>
                <strong>Compartilhamento de tela indisponível neste navegador ou dispositivo.</strong>
                <p>
                  Isso é comum em celulares e em páginas abertas sem HTTPS. Usem o modo Vídeo sincronizado ou o
                  modo Escolher link para assistirem juntos.
                </p>
              </div>
            </div>
          )}

          {localShare.error && (
            <div className="callout callout--danger" role="alert">
              <AlertTriangle size={19} aria-hidden="true" />
              <p>{localShare.error}</p>
            </div>
          )}

          {localShare.endedByBrowser && !localShare.error && (
            <div className="callout callout--info" role="status">
              <Info size={19} aria-hidden="true" />
              <p>O compartilhamento anterior foi encerrado pelo controle do navegador.</p>
            </div>
          )}

          {localShare.warning && !localShare.error && (
            <div className="callout callout--warning" role="status">
              <Info size={19} aria-hidden="true" />
              <p>{localShare.warning}</p>
            </div>
          )}

          <div className="button-row button-row--center">
            {supported ? (
              <button
                type="button"
                className="btn btn--primary btn--lg"
                onClick={() => void peer.startScreenShare()}
                disabled={!otherOnline || localShare.phase === 'starting'}
              >
                {localShare.phase === 'starting' ? (
                  <LoaderCircle className="spin" size={19} aria-hidden="true" />
                ) : (
                  <MonitorUp size={19} aria-hidden="true" />
                )}
                {localShare.phase === 'starting' ? 'Aguardando você escolher a tela…' : 'Compartilhar minha tela'}
              </button>
            ) : (
              <>
                <button type="button" className="btn btn--primary" onClick={() => session.changeMode('watch')}>
                  <Tv size={18} aria-hidden="true" />
                  Usar vídeo sincronizado
                </button>
                <button type="button" className="btn btn--secondary" onClick={() => session.changeMode('link')}>
                  <Link2 size={18} aria-hidden="true" />
                  Escolher link
                </button>
              </>
            )}
          </div>

          {supported && !otherOnline && (
            <p className="empty-note" role="status">
              <LoaderCircle className="spin" size={16} aria-hidden="true" />
              Aguardando {partnerName || 'a outra pessoa'} entrar na sala para compartilhar.
            </p>
          )}

          {supported && otherOnline && (
            <p className="hint-line">
              <ShieldCheck size={16} aria-hidden="true" />
              O navegador só pede permissão de tela depois que você toca no botão. O microfone só é solicitado ao
              ativar o microfone, e você pode escolher não incluir o áudio da tela.
            </p>
          )}

          <div className="button-row button-row--center screen-empty__alternatives">
            {supported && (
              <>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => session.changeMode('watch')}>
                  <Play size={16} aria-hidden="true" />
                  Vídeo sincronizado
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => session.changeMode('link')}>
                  <Link2 size={16} aria-hidden="true" />
                  Escolher link
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="callout callout--info compat-note">
        <Info size={19} aria-hidden="true" />
        <div>
          <strong>Compatibilidade</strong>
          <p>
            Compartilhamento de tela e áudio varia conforme navegador e sistema. Em computadores, a captura de
            tela funciona nos navegadores atuais; o áudio da aba ou do sistema só aparece quando o navegador
            oferece essa opção. Em celulares, muitos navegadores não permitem compartilhar a tela ou capturar o
            áudio do sistema. Se não funcionar, usem o modo Vídeo sincronizado ou o modo Escolher link.
          </p>
        </div>
      </div>
    </section>
  );
}
