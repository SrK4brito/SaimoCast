export type SyncAction = 'play' | 'pause' | 'seek' | 'state' | 'tick';

export interface SyncPayload {
  action: SyncAction;
  /** Posição do vídeo, em segundos, no instante de referenceTime. */
  position: number;
  /** Horário do remetente (ms desde a época) em que a posição foi medida. */
  referenceTime: number;
  /** Estado de reprodução do remetente naquele instante. */
  playing: boolean;
}

/** Acima deste desvio (em segundos) corrigimos a posição com um seek. */
export const SEEK_THRESHOLD_SECONDS = 0.75;
/** Para a ação explícita de seek, aceitamos uma diferença um pouco menor. */
export const EXPLICIT_SEEK_THRESHOLD_SECONDS = 0.2;
/** O líder envia um "tick" periódico; só corrigimos desvios maiores que isto. */
export const TICK_SEEK_THRESHOLD_SECONDS = 0.9;
/** Não fazemos seeks em rajada, exceto se o atraso for muito grande. */
export const SEEK_COOLDOWN_MS = 1500;
export const HARD_DRIFT_SECONDS = 3;
export const MAX_POSITION_SECONDS = 7 * 24 * 60 * 60;

export interface SyncPlanInput {
  action: SyncAction;
  localPosition: number;
  localPlaying: boolean;
  targetPosition: number;
  targetPlaying: boolean;
  now: number;
  lastSeekAt: number;
}

export interface SyncPlan {
  targetPosition: number;
  drift: number;
  shouldSeek: boolean;
  shouldPlay: boolean;
  shouldPause: boolean;
}

export function clampPosition(position: number, duration?: number): number {
  if (!Number.isFinite(position) || position < 0) return 0;
  const max = Number.isFinite(duration) && (duration ?? 0) > 0 ? (duration as number) : MAX_POSITION_SECONDS;
  return Math.min(position, max);
}

/**
 * Offset = relógio do outro participante − meu relógio (em ms).
 * t0 = envio (meu relógio), t1 = recebimento no outro, t2 = resposta recebida (meu relógio).
 */
export function computeClockOffset(t0: number, t1: number, t2: number): number | null {
  if (![t0, t1, t2].every(Number.isFinite)) return null;
  const rtt = t2 - t0;
  if (rtt < 0 || rtt > 10_000) return null;
  return t1 - (t0 + rtt / 2);
}

/**
 * Converte a posição de referência do remetente para "agora" no relógio local.
 * O elapsed é limitado a zero (eventos do futuro por pequenos desvios de relógio)
 * e a um máximo defensivo de 12 horas.
 */
export function computeTargetPosition(input: {
  action: SyncAction;
  position: number;
  playing: boolean;
  referenceTime: number;
  now: number;
  clockOffsetMs: number;
}): { position: number; elapsedSeconds: number } {
  const { action, position, playing, referenceTime, now, clockOffsetMs } = input;
  const safeOffset = Number.isFinite(clockOffsetMs) ? clockOffsetMs : 0;
  const referenceLocal = referenceTime - safeOffset;
  if (action === 'pause' || !playing) {
    return { position: clampPosition(position), elapsedSeconds: 0 };
  }
  const elapsedMs = Math.max(0, now - referenceLocal);
  const elapsedSeconds = Math.min(elapsedMs, 12 * 3600 * 1000) / 1000;
  return { position: clampPosition(position + elapsedSeconds), elapsedSeconds };
}

/**
 * Decide com cuidado como aplicar um comando remoto:
 * - Nunca alterna play/pause para "corrigir" pequenos desvios.
 * - Só faz seek quando o desvio passa do limite.
 * - "tick" é um batimento do líder: no máximo corrige a posição, nunca muda play/pause.
 */
export function planSyncCorrection(input: SyncPlanInput): SyncPlan {
  const targetPosition = clampPosition(input.targetPosition);
  const drift = input.localPosition - targetPosition;
  const absDrift = Math.abs(drift);
  const sinceLastSeek = input.now - input.lastSeekAt;
  const cooldownActive = input.lastSeekAt > 0 && sinceLastSeek < SEEK_COOLDOWN_MS;

  if (input.action === 'tick') {
    const threshold = cooldownActive ? HARD_DRIFT_SECONDS : TICK_SEEK_THRESHOLD_SECONDS;
    return {
      targetPosition,
      drift,
      shouldSeek: absDrift > threshold,
      shouldPlay: false,
      shouldPause: false,
    };
  }

  const shouldPlay = input.targetPlaying && !input.localPlaying;
  const shouldPause = !input.targetPlaying && input.localPlaying;
  const threshold = input.action === 'seek' ? EXPLICIT_SEEK_THRESHOLD_SECONDS : SEEK_THRESHOLD_SECONDS;
  const shouldSeek = absDrift > threshold && !(cooldownActive && absDrift < HARD_DRIFT_SECONDS);

  return {
    targetPosition,
    drift,
    shouldSeek,
    shouldPlay,
    shouldPause,
  };
}

export function chooseBestClockOffset(samples: Array<{ offsetMs: number; rttMs: number }>): number | null {
  if (samples.length === 0) return null;
  const valid = samples.filter((s) => Number.isFinite(s.offsetMs) && Number.isFinite(s.rttMs) && s.rttMs >= 0);
  if (valid.length === 0) return null;
  // Amostras com menor RTT tendem a sofrer menos com atraso assimétrico.
  const sorted = [...valid].sort((a, b) => a.rttMs - b.rttMs);
  const best = sorted.slice(0, Math.min(3, sorted.length));
  return best.reduce((sum, s) => sum + s.offsetMs, 0) / best.length;
}
