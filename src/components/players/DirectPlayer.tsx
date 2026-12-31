import { useEffect, useMemo, useRef } from 'react';
import type { MediaSelection } from '../../types';
import type { PlayerCallbacks, WatchAdapter } from './types';

interface DirectPlayerProps {
  media: MediaSelection;
  callbacks: PlayerCallbacks;
}

function directErrorMessage(code: number | undefined): string {
  switch (code) {
    case 1:
      return 'O carregamento da mídia foi interrompido. Tente novamente.';
    case 2:
      return 'Falha de rede ao carregar a mídia. Verifique a conexão ou se o link ainda está válido.';
    case 3:
      return 'O navegador encontrou um erro ao decodificar a mídia.';
    case 4:
      return 'Não foi possível reproduzir esta mídia. O formato pode não ser suportado pelo navegador, o link pode ter expirado ou a fonte bloqueou o acesso.';
    default:
      return 'Não foi possível carregar a mídia.';
  }
}

export function DirectPlayer({ media, callbacks }: DirectPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const readyRef = useRef(false);

  const adapter = useMemo<WatchAdapter>(
    () => ({
      getPosition: () => videoRef.current?.currentTime ?? 0,
      getDuration: () => {
        const d = videoRef.current?.duration;
        return typeof d === 'number' && Number.isFinite(d) ? d : 0;
      },
      isPaused: () => videoRef.current?.paused ?? true,
      play: () => {
        const video = videoRef.current;
        if (!video) return;
        return video.play();
      },
      pause: () => videoRef.current?.pause(),
      seek: (position: number) => {
        const video = videoRef.current;
        if (!video) return;
        try {
          video.currentTime = Math.max(0, position);
        } catch {
          // metadados ainda não disponíveis
        }
      },
      setVolume: (volume: number, muted: boolean) => {
        const video = videoRef.current;
        if (!video) return;
        video.volume = Math.min(1, Math.max(0, volume));
        video.muted = muted;
      },
    }),
    [],
  );

  useEffect(() => {
    readyRef.current = false;
    callbacksRef.current.onBuffering(true);
  }, [media.url]);

  return (
    <video
      ref={videoRef}
      className="player-media player-media--clickable"
      src={media.url}
      playsInline
      preload="metadata"
      controls={false}
      onClick={() => callbacksRef.current.onSurfaceClick?.()}
      onLoadedMetadata={(event) => {
        const video = event.currentTarget;
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        callbacksRef.current.onDuration(duration);
        if (!readyRef.current) {
          readyRef.current = true;
          callbacksRef.current.onReady(adapter);
        }
        callbacksRef.current.onTimeUpdate(video.currentTime, duration);
      }}
      onCanPlay={() => callbacksRef.current.onBuffering(false)}
      onPlaying={() => callbacksRef.current.onBuffering(false)}
      onWaiting={() => callbacksRef.current.onBuffering(true)}
      onPlay={(event) => {
        callbacksRef.current.onBuffering(false);
        callbacksRef.current.onPlayState(true, event.currentTarget.currentTime);
      }}
      onPause={(event) => {
        callbacksRef.current.onPlayState(false, event.currentTarget.currentTime);
      }}
      onSeeked={(event) => {
        callbacksRef.current.onSeeked(event.currentTarget.currentTime);
      }}
      onTimeUpdate={(event) => {
        const video = event.currentTarget;
        callbacksRef.current.onTimeUpdate(
          video.currentTime,
          Number.isFinite(video.duration) ? video.duration : 0,
        );
      }}
      onEnded={(event) => {
        const video = event.currentTarget;
        callbacksRef.current.onEnded(
          Number.isFinite(video.duration) ? video.duration : video.currentTime,
        );
      }}
      onError={(event) => {
        readyRef.current = false;
        callbacksRef.current.onError(directErrorMessage(event.currentTarget.error?.code));
      }}
    />
  );
}
