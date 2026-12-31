import { useCallback, useEffect, useRef, useState } from 'react';

export interface ControlsVisibility {
  /** Controles embaixo (volume, tela cheia) estão visíveis? */
  visible: boolean;
  /** Está trancado? Quando true, nada aparece (nem cadeado nem controles). */
  locked: boolean;
  /** O cadeado no canto esquerdo está visível agora? */
  lockVisible: boolean;
  show: () => void;
  hide: () => void;
  toggleLock: () => void;
  lock: () => void;
  unlock: () => void;
}

/**
 * Gerencia auto-hide de controles e cadeado de travamento em tela cheia.
 *
 * Regras:
 * - Destravado: controles embaixo aparecem. Se não interagir, controles + cadeado
 *   somem em 3s. Qualquer toque na tela re-exibe tudo e reinicia o timer.
 * - Trancando (ato de trancar): o cadeado aparece por 2s e some. Enquanto trancado,
 *   nada aparece (nem cadeado nem controles embaixo).
 * - Destrancando: controles embaixo voltam a aparecer; cadeado aparece por 3s
 *   e some se não interagir.
 */
export function useControlsVisibility(autoHideUnlockedMs = 3000, lockShowMs = 2000): ControlsVisibility {
  const [visible, setVisible] = useState(true);
  const [locked, setLocked] = useState(false);
  const [lockVisible, setLockVisible] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const schedule = useCallback(() => {
    clear();
    if (locked) {
      // Trancado: cadeado some em lockShowMs, controles nunca aparecem.
      timerRef.current = setTimeout(() => setLockVisible(false), lockShowMs);
    } else {
      // Destravado: cadeado e controles somem em autoHideUnlockedMs.
      timerRef.current = setTimeout(() => {
        setLockVisible(false);
        setVisible(false);
      }, autoHideUnlockedMs);
    }
  }, [clear, locked, autoHideUnlockedMs, lockShowMs]);

  const show = useCallback(() => {
    clear();
    setLockVisible(true);
    if (!locked) setVisible(true);
    schedule();
  }, [clear, locked, schedule]);

  const hide = useCallback(() => {
    clear();
    setLockVisible(false);
    setVisible(false);
  }, [clear]);

  const lock = useCallback(() => {
    clear();
    setLocked(true);
    setVisible(false);
    setLockVisible(true);
    schedule();
  }, [clear, schedule]);

  const unlock = useCallback(() => {
    setLocked(false);
    setVisible(true);
    setLockVisible(true);
    schedule();
  }, [schedule]);

  const toggleLock = useCallback(() => {
    if (locked) unlock(); else lock();
  }, [locked, lock, unlock]);

  useEffect(() => {
    schedule();
    return () => clear();
  }, [schedule, clear]);

  return { visible, locked, lockVisible, show, hide, toggleLock, lock, unlock };
}
