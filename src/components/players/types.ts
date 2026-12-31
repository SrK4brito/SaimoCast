export interface WatchAdapter {
  getPosition(): number;
  getDuration(): number;
  isPaused(): boolean;
  play(): void | Promise<void>;
  pause(): void;
  seek(position: number): void;
  setVolume(volume: number, muted: boolean): void;
}

export interface PlayerCallbacks {
  onReady: (adapter: WatchAdapter) => void;
  onPlayState: (playing: boolean, position: number) => void;
  onSeeked: (position: number) => void;
  onTimeUpdate: (position: number, duration: number) => void;
  onDuration: (duration: number) => void;
  onBuffering: (buffering: boolean) => void;
  onEnded: (position: number) => void;
  onError: (message: string) => void;
  onSurfaceClick?: () => void;
}
