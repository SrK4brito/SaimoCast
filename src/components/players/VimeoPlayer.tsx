import { useEffect, useMemo, useRef } from 'react';
import Player from '@vimeo/player';
import type { MediaSelection } from '../../types';
import { buildVimeoEmbedUrl } from '../../lib/media';
import type { PlayerCallbacks, WatchAdapter } from './types';

function vimeoErrorMessage(name: string | undefined): string {
  const lower = (name ?? '').toLowerCase();
  if (lower.includes('privacy')) {
    return 'Este vídeo do Vimeo é privado e não permite incorporação aqui. Abra no Vimeo ou usem o compartilhamento de tela.';
  }
  if (lower.includes('password')) {
    return 'Este vídeo do Vimeo exige senha. Abra no Vimeo ou usem o compartilhamento de tela.';
  }
  if (lower.includes('notfound')) {
    return 'O vídeo do Vimeo não foi encontrado ou foi removido.';
  }
  return 'O Vimeo não permitiu reproduzir este vídeo incorporado. Abra no Vimeo ou usem o compartilhamento de tela.';
}

interface VimeoPlayerProps {
  media: MediaSelection;
  callbacks: PlayerCallbacks;
}

export function VimeoPlayer({ media, callbacks }: VimeoPlayerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const playerRef = useRef<Player | null>(null);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const pausedRef = useRef(true);
  const positionRef = useRef(0);
  const durationRef = useRef(0);

  const adapter = useMemo<WatchAdapter>(
    () => ({
      getPosition: () => positionRef.current,
      getDuration: () => durationRef.current,
      isPaused: () => pausedRef.current,
      play: () => playerRef.current?.play().then(() => undefined),
      pause: () => {
        void playerRef.current?.pause().catch(() => undefined);
      },
      seek: (position: number) => {
        const target = Math.max(0, position);
        positionRef.current = target;
        void playerRef.current?.setCurrentTime(target).catch(() => undefined);
      },
      setVolume: (volume: number, muted: boolean) => {
        void playerRef.current?.setVolume(muted ? 0 : Math.min(1, Math.max(0, volume))).catch(() => undefined);
      },
    }),
    [],
  );

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let cancelled = false;
    let player: Player;

    try {
      player = new Player(iframe);
    } catch {
      callbacksRef.current.onError(
        'Não foi possível iniciar o player oficial do Vimeo. Abra o link diretamente ou usem o compartilhamento de tela.',
      );
      return;
    }

    callbacksRef.current.onBuffering(true);

    const onPlay = (data: { seconds: number }) => {
      if (cancelled) return;
      pausedRef.current = false;
      positionRef.current = data.seconds;
      callbacksRef.current.onBuffering(false);
      callbacksRef.current.onPlayState(true, data.seconds);
    };
    const onPause = (data: { seconds: number }) => {
      if (cancelled) return;
      pausedRef.current = true;
      positionRef.current = data.seconds;
      callbacksRef.current.onPlayState(false, data.seconds);
    };
    const onTimeUpdate = (data: { seconds: number; duration: number }) => {
      if (cancelled) return;
      positionRef.current = data.seconds;
      if (Number.isFinite(data.duration) && data.duration > 0) durationRef.current = data.duration;
      callbacksRef.current.onTimeUpdate(data.seconds, durationRef.current);
    };
    const onSeeked = (data: { seconds: number }) => {
      if (cancelled) return;
      positionRef.current = data.seconds;
      callbacksRef.current.onSeeked(data.seconds);
    };
    const onEnded = (data: { seconds: number }) => {
      if (cancelled) return;
      pausedRef.current = true;
      positionRef.current = data.seconds || durationRef.current;
      callbacksRef.current.onPlayState(false, positionRef.current);
      callbacksRef.current.onEnded(positionRef.current);
    };
    const onBuffering = () => {
      if (!cancelled) callbacksRef.current.onBuffering(true);
    };
    const onBufferEnd = () => {
      if (!cancelled) callbacksRef.current.onBuffering(false);
    };
    const onError = (data: { name?: string }) => {
      if (cancelled) return;
      callbacksRef.current.onBuffering(false);
      callbacksRef.current.onError(vimeoErrorMessage(data?.name));
    };

    player.on('play', onPlay);
    player.on('pause', onPause);
    player.on('timeupdate', onTimeUpdate);
    player.on('seeked', onSeeked);
    player.on('ended', onEnded);
    player.on('bufferstart', onBuffering);
    player.on('bufferend', onBufferEnd);
    player.on('error', onError);

    player
      .ready()
      .then(async () => {
        if (cancelled) return;
        playerRef.current = player;
        try {
          const [paused, duration, position] = await Promise.all([
            player.getPaused(),
            player.getDuration(),
            player.getCurrentTime(),
          ]);
          if (cancelled) return;
          pausedRef.current = paused;
          durationRef.current = Number.isFinite(duration) ? duration : 0;
          positionRef.current = Number.isFinite(position) ? position : 0;
        } catch {
          // mantém os valores iniciais se alguma consulta falhar
        }
        if (cancelled) return;
        callbacksRef.current.onBuffering(false);
        callbacksRef.current.onDuration(durationRef.current);
        callbacksRef.current.onTimeUpdate(positionRef.current, durationRef.current);
        callbacksRef.current.onReady(adapter);
      })
      .catch(() => {
        if (cancelled) return;
        callbacksRef.current.onBuffering(false);
        callbacksRef.current.onError(
          'Não foi possível carregar o player oficial do Vimeo. Verifique a conexão ou abra o link diretamente.',
        );
      });

    return () => {
      cancelled = true;
      playerRef.current = null;
      try {
        void player.destroy().catch(() => undefined);
      } catch {
        // player já removido pelo React
      }
    };
  }, [adapter, media.providerId, media.providerHash]);

  return (
    <iframe
      ref={iframeRef}
      className="player-media"
      src={buildVimeoEmbedUrl(media.providerId ?? '', media.providerHash)}
      title={`Player do Vimeo: ${media.title}`}
      allow="autoplay; fullscreen; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
