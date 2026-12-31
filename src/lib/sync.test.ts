import { describe, expect, it } from 'vitest';
import {
  HARD_DRIFT_SECONDS,
  SEEK_COOLDOWN_MS,
  chooseBestClockOffset,
  clampPosition,
  computeClockOffset,
  computeTargetPosition,
  planSyncCorrection,
} from './sync';

describe('computeClockOffset', () => {
  it('calcula o offset simétrico em uma rede sem atraso', () => {
    // Relógio do outro está 5s adiantado; RTT de 100ms.
    expect(computeClockOffset(10_000, 15_050, 10_100)).toBe(5_000);
  });

  it('aceita offset negativo quando o outro relógio está atrasado', () => {
    // (t0 + t2) / 2 = 20_050; t1 = 17_950 → offset de -2_100 ms.
    expect(computeClockOffset(20_000, 17_950, 20_100)).toBe(-2_100);
  });

  it('rejeita tempos inválidos e RTT fora do limite', () => {
    expect(computeClockOffset(Number.NaN, 10, 20)).toBeNull();
    expect(computeClockOffset(10, 10, 5)).toBeNull();
    expect(computeClockOffset(0, 10, 10_001)).toBeNull();
  });
});

describe('chooseBestClockOffset', () => {
  it('retorna null sem amostras válidas', () => {
    expect(chooseBestClockOffset([])).toBeNull();
    expect(chooseBestClockOffset([{ offsetMs: Number.NaN, rttMs: 10 }])).toBeNull();
  });

  it('favorece as amostras de menor RTT', () => {
    const value = chooseBestClockOffset([
      { offsetMs: 5_000, rttMs: 400 },
      { offsetMs: 1_000, rttMs: 20 },
      { offsetMs: 1_200, rttMs: 40 },
      { offsetMs: -8_000, rttMs: 900 },
    ]);
    // Usa as três amostras de menor RTT (20ms, 40ms e 400ms).
    expect(value).toBeCloseTo((1_000 + 1_200 + 5_000) / 3, 5);
  });
});

describe('computeTargetPosition', () => {
  it('não avança a posição quando está pausado', () => {
    const result = computeTargetPosition({
      action: 'pause',
      position: 42,
      playing: false,
      referenceTime: 1_000,
      now: 50_000,
      clockOffsetMs: 0,
    });
    expect(result.position).toBe(42);
    expect(result.elapsedSeconds).toBe(0);
  });

  it('avança a posição conforme o tempo desde a referência', () => {
    const result = computeTargetPosition({
      action: 'play',
      position: 10,
      playing: true,
      referenceTime: 5_000,
      now: 8_500,
      clockOffsetMs: 0,
    });
    expect(result.position).toBeCloseTo(13.5, 5);
    expect(result.elapsedSeconds).toBeCloseTo(3.5, 5);
  });

  it('compensa o offset entre os relógios', () => {
    // O outro relógio está 2s adiantado; referência 12_000 no relógio dele
    // equivale a 10_000 no meu. Agora são 12_000 no meu relógio: 2s passaram.
    const result = computeTargetPosition({
      action: 'tick',
      position: 100,
      playing: true,
      referenceTime: 12_000,
      now: 12_000,
      clockOffsetMs: 2_000,
    });
    expect(result.position).toBeCloseTo(102, 5);
  });

  it('nunca volta no tempo quando a referência parece estar no futuro', () => {
    const result = computeTargetPosition({
      action: 'play',
      position: 5,
      playing: true,
      referenceTime: 9_000,
      now: 8_000,
      clockOffsetMs: 0,
    });
    expect(result.elapsedSeconds).toBe(0);
    expect(result.position).toBe(5);
  });

  it('limita o avanço a 12 horas', () => {
    const result = computeTargetPosition({
      action: 'play',
      position: 0,
      playing: true,
      referenceTime: 1_000,
      now: 1_000 + 30 * 3600 * 1000,
      clockOffsetMs: 0,
    });
    expect(result.position).toBe(12 * 3600);
    expect(result.elapsedSeconds).toBe(12 * 3600);
  });

  it('nunca retorna posição negativa', () => {
    const result = computeTargetPosition({
      action: 'pause',
      position: -20,
      playing: false,
      referenceTime: 1_000,
      now: 2_000,
      clockOffsetMs: 0,
    });
    expect(result.position).toBe(0);
  });
});

describe('planSyncCorrection', () => {
  const base = {
    action: 'play' as const,
    localPosition: 10,
    localPlaying: false,
    targetPosition: 10,
    targetPlaying: true,
    now: 100_000,
    lastSeekAt: 0,
  };

  it('manda tocar quando o alvo está tocando e o player local está pausado', () => {
    const plan = planSyncCorrection(base);
    expect(plan.shouldPlay).toBe(true);
    expect(plan.shouldPause).toBe(false);
    expect(plan.shouldSeek).toBe(false);
  });

  it('manda pausar quando o alvo pausou e o player local continua tocando', () => {
    const plan = planSyncCorrection({ ...base, action: 'pause', localPlaying: true, targetPlaying: false });
    expect(plan.shouldPause).toBe(true);
    expect(plan.shouldPlay).toBe(false);
  });

  it('não busca pequenos desvios abaixo do limite', () => {
    const plan = planSyncCorrection({ ...base, localPlaying: true, localPosition: 10.5 });
    expect(plan.drift).toBeCloseTo(0.5, 5);
    expect(plan.shouldSeek).toBe(false);
  });

  it('faz seek quando o desvio passa do limite', () => {
    const plan = planSyncCorrection({ ...base, localPlaying: true, localPosition: 12 });
    expect(plan.shouldSeek).toBe(true);
    expect(plan.targetPosition).toBe(10);
  });

  it('respeita o cooldown entre seeks, exceto para desvios grandes', () => {
    const recentSeek = { ...base, localPlaying: true, lastSeekAt: 100_000 - (SEEK_COOLDOWN_MS - 200) };

    const small = planSyncCorrection({ ...recentSeek, localPosition: 11.5 });
    expect(Math.abs(small.drift)).toBeGreaterThan(0.75);
    expect(small.shouldSeek).toBe(false);

    const hard = planSyncCorrection({ ...recentSeek, localPosition: 10 + HARD_DRIFT_SECONDS + 0.5 });
    expect(hard.shouldSeek).toBe(true);

    const afterCooldown = planSyncCorrection({
      ...base,
      localPlaying: true,
      lastSeekAt: 100_000 - SEEK_COOLDOWN_MS,
      localPosition: 11.5,
    });
    expect(afterCooldown.shouldSeek).toBe(true);
  });

  it('aplica limite mais rígido para a ação explícita de seek', () => {
    const plan = planSyncCorrection({
      ...base,
      action: 'seek',
      localPlaying: true,
      localPosition: 10.3,
      targetPosition: 10,
    });
    expect(plan.shouldSeek).toBe(true);
    expect(plan.shouldPlay).toBe(false);
    expect(plan.shouldPause).toBe(false);
  });

  it('tick nunca alterna play/pause, mesmo com estados diferentes', () => {
    const plan = planSyncCorrection({
      ...base,
      action: 'tick',
      localPlaying: false,
      targetPlaying: true,
      localPosition: 10.2,
    });
    expect(plan.shouldPlay).toBe(false);
    expect(plan.shouldPause).toBe(false);
    expect(plan.shouldSeek).toBe(false);
  });

  it('tick corrige apenas desvios sustentados', () => {
    const moderate = planSyncCorrection({
      ...base,
      action: 'tick',
      localPlaying: true,
      localPosition: 10.6,
    });
    expect(moderate.shouldSeek).toBe(false);

    const sustained = planSyncCorrection({
      ...base,
      action: 'tick',
      localPlaying: true,
      localPosition: 11.2,
    });
    expect(sustained.shouldSeek).toBe(true);
  });

  it('tick durante o cooldown só corrige com desvio muito grande', () => {
    const recentSeek = {
      ...base,
      action: 'tick' as const,
      localPlaying: true,
      lastSeekAt: 100_000 - 500,
    };
    expect(planSyncCorrection({ ...recentSeek, localPosition: 11.2 }).shouldSeek).toBe(false);
    expect(planSyncCorrection({ ...recentSeek, localPosition: 13.4 }).shouldSeek).toBe(true);
  });

  it('limita a posição alvo a valores não negativos', () => {
    const plan = planSyncCorrection({ ...base, targetPosition: -50, localPosition: 0 });
    expect(plan.targetPosition).toBe(0);
  });
});

describe('clampPosition', () => {
  it('normaliza valores inválidos e respeita a duração', () => {
    expect(clampPosition(Number.NaN)).toBe(0);
    expect(clampPosition(-10)).toBe(0);
    expect(clampPosition(500, 120)).toBe(120);
    expect(clampPosition(50, 0)).toBe(50);
    expect(clampPosition(1e12)).toBeLessThanOrEqual(7 * 24 * 3600);
  });
});
